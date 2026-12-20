---
type: case-debug
date: 2026-12-20
tags: [debug, backend, db, postgres, alembic, pytest, ci]
status: solved
publish: true
---
# Migration round-trip test deadlocks only on slow CI

One PostgreSQL test failed on [[CI-CD|CI]] for [[PR]] #1465 with `deadlock detected`, and passed every time locally. The PR added a background thread that reads from the database, so that thread was the first suspect. It was not involved.

==The test downgrades the schema while the application is still running. The application's dispatcher makes its first tick 2.0 s after start, and that tick takes two table locks in the opposite order to the downgrade.== Locally the test ends in about 1.3 s, before the first tick. The deadlock was already on `main`; the fix stops the dispatcher before the downgrade.

## Observed symptoms

Job "▒▒▒▒▒▒▒▒▒▒▒▒ PostgreSQL (3)", run 50546849739, PR head `4e02466d1`, 2026-12-19 about 22:40 UTC:

```
FAILED tests/test_step_prediction.py::test_step_postgres_frozen_history_asset_protection_and_migration_roundtrip[postgres] - sqlalchemy.exc.OperationalError: (psycopg.errors.DeadlockDetected) deadlock detected
DETAIL:  Process 6028 waits for AccessExclusiveLock on relation 337233 of database 16384; blocked by process 6031.
Process 6031 waits for AccessShareLock on relation 338945 of database 16384; blocked by process 6028.
HINT:  See server log for query details.
1 failed, 3297 passed in 949.11s (0:15:49)
```

The traceback ends in the downgrade of an existing migration, not the one the PR adds:

```
command.downgrade(config, "20261013_0044")
versions/20261213_0553_task_floefd_registrations_and_runs.py:220: in downgrade
op.drop_table  ->  DROP TABLE task_floefd_runs
```

## Reproduction

The plain test does not reproduce it locally: 25 runs in a loop all passed, each in 1.23-1.65 s.

It reproduces every time once the downgrade is held open between its `DROP INDEX` and its `DROP TABLE`. A scratch test patches `alembic.ddl.impl.DefaultImpl.drop_index` to sleep 3 s after dropping `ix_task_floefd_run_dispatch`, prints `pg_locks` joined to `pg_stat_activity`, then lets the downgrade continue:

```bash
PYTHONPATH=tests .venv/bin/python -m pytest -p no:cacheprovider -p conftest -s -q --rootdir . -c pyproject.toml $TMPDIR/dl/test_deadlock_window.py
```

On a clean export of `main` (`f999a42b4`), without the PR:

```
(1422027, 14042785, 'task_floefd_runs', 'AccessShareLock', False, 'UPDATE wf_executions SET status=$1::VARCHAR, recovery_reason=$2::VARCHAR WHERE wf_executions.status = $3::VARCHAR AND wf_executions.recovery_reason...
(1422027, 14041955, 'wf_executions', 'RowExclusiveLock', True, 'UPDATE wf_executions ...
DETAIL:  Process 1422020 waits for AccessExclusiveLock on relation 14041955 of database 16384; blocked by process 1422027.
Process 1422027 waits for AccessShareLock on relation 14042785 of database 16384; blocked by process 1422020.
1 failed in 5.52s
```

The method is written up as [[widen-the-race-window-to-reproduce-a-timing-bug]].

## Investigation timeline

1. **Suspected the PR's own background read-ahead.** The PR starts a thread that reads a file's inventory after an upload, and the failing job was the PR's. I guessed that this thread held a share lock on `tasks` while the downgrade wanted an exclusive one. There was no evidence yet, so the job was not re-run: a green re-run would have hidden a real defect. The question went to a subagent with three things to return: evidence for the other connection's identity, a local reproduction, and the smallest fix.

2. **The read-ahead cannot run in this test.** Two lines rule it out:

   | Where | What it does |
   | --- | --- |
   | `tests/conftest.py:41` | `os.environ["▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒"] = "false"`; the read-ahead returns early unless structure is enabled |
   | `tests/conftest.py:173-178` | autouse fixture `no_inventory_read_ahead` replaces `InventoryReadAhead.submit` with `lambda self, read: False` |

   The second is a fixture the PR itself added, to keep the read-ahead out of other tests' schema teardown.

3. **Named the two relations.** In the CI error, relation 337233 is `wf_executions` and 338945 is `task_floefd_runs` (the subagent's mapping; the command it used is not recorded). Neither is a table the PR touches. The process that waited for `AccessShareLock` on `task_floefd_runs` had to be a reader of that table that already held something on `wf_executions`.

4. **Found the reader.** The dispatcher loop (`services/execution_dispatcher.py:194`) waits `interval_seconds = 2.0`, then runs a tick in a thread. Its FloEFD tick calls `pump` (`services/task_floefd_runs.py:1115`), which first repairs legacy marks with one statement:

   ```
   UPDATE wf_executions SET status = 'bound', recovery_reason = NULL
   WHERE status = 'recovery_needed' AND ... AND EXISTS (SELECT run_id FROM task_floefd_runs WHERE ...)
   ```

   PostgreSQL locks `wf_executions` (`RowExclusiveLock`) first, then `task_floefd_runs` (`AccessShareLock`).

5. **Read the downgrade.** `downgrade()` in `20261213_0553_task_floefd_registrations_and_runs.py` runs in one transaction (`migrations/env.py:87`). `op.drop_index(..., table_name="task_floefd_runs")` takes `AccessExclusiveLock` on `task_floefd_runs`. `op.drop_table("task_floefd_runs")` then needs `AccessExclusiveLock` on `wf_executions`, because the table has a foreign key to it (`fk_task_floefd_execution_run`). The order is the reverse of step 4.

6. **Plain loop: no failure.** 25 local runs passed in 1.23-1.65 s each. The dispatcher's first tick comes at 2.0 s, so locally the application is gone before the pump ever runs. The CI duration of this one test was not recorded; that it ran past 2 s there is inferred from the deadlock.

7. **Widened the window.** With the 3 s sleep between `DROP INDEX` and `DROP TABLE`, the test deadlocked on the PR head and on plain `main`, and the lock dump showed the `UPDATE wf_executions` statement as the other process (see Reproduction). **The failure predates the PR.**

8. **Stopped the dispatcher first.** The same scratch test with the dispatcher stopped before the downgrade passed, and the lock dump showed only autovacuum.

## Root cause

Two transactions take the same two table locks in opposite orders, and the test lets them overlap:

![The pump's UPDATE holds wf_executions and waits for task_floefd_runs, while the downgrade holds task_floefd_runs and waits for wf_executions.](../../Diagrams/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.lock-cycle.svg)

| Process | Holds | Waits for |
| --- | --- | --- |
| Pump, `UPDATE wf_executions ... EXISTS (task_floefd_runs)` | `RowExclusiveLock` on `wf_executions` | `AccessShareLock` on `task_floefd_runs` |
| Downgrade, after `DROP INDEX` | `AccessExclusiveLock` on `task_floefd_runs` | `AccessExclusiveLock` on `wf_executions` for `DROP TABLE` |

The overlap needs the test to be alive at the dispatcher's 2.0 s tick. That happens only on a slow runner, which is why the failure looked tied to whichever PR was in CI at the time.

## Fix

Test-side only, 17 added lines, merged with PR #1465:

| File | Change |
| --- | --- |
| `tests/test_step_prediction.py:557` | new helper `stop_background_pumps(client)`: sets `app.state.execution_dispatcher_stop` and awaits `app.state.execution_dispatcher_task` through `client.portal.call` |
| `tests/test_step_prediction.py:1447` | calls it before `command.downgrade(config, "20261013_0044")` |
| `tests/test_step_volume.py:714` | same call before `command.downgrade(config, "20261014_0046")`, which had the same exposure |

Two tests already stopped the dispatcher this way (`tests/test_execution_api.py:19-24`, `tests/test_trial_api_gate.py:110-115`); the helper copies them. On the next head (`c3836cd54`) all three PostgreSQL shards passed.

The product code was left alone because real deploys never run this interleaving: `deploy/trial/receive.sh:720-727` stops both units before `alembic upgrade head`, and a rollback restores a `pg_dump` snapshot instead of running a downgrade. The customer-package deploy scripts were not checked.

One related path was flagged and not reproduced: the PR's own migration `20261219_0557` holds `AccessExclusiveLock` on `tasks` during its downgrade, which could meet another dispatcher query. The same helper covers it.

## Lessons and small tricks

- **A failure in a PR's CI run is not yet a failure of the PR.** The relation numbers in the `DETAIL` line named two tables the PR does not touch. Mapping them first would have skipped the wrong hypothesis.
- **Holding the re-run was right.** A re-run would very likely have passed and the deadlock would have stayed on `main`.
- **A test that changes the schema under a running application has to stop the application's background loops first.** Lesson for agents: [[stop-background-loops-before-migrating-under-a-live-test-app]].
- **A timing bug that will not reproduce can be forced** by sleeping between the two lock acquisitions and dumping `pg_locks` during the sleep: [[widen-the-race-window-to-reproduce-a-timing-bug]]. Running the same forced test on the base branch settles whether the change under review caused it.

## Related
- [[widen-the-race-window-to-reproduce-a-timing-bug]]
- [[stop-background-loops-before-migrating-under-a-live-test-app]]
- [[reproduce-before-fixing-verify-after]]
- [[2026-11-05-requests-hang-then-fail-in-500-batches]]
- [[2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
- [[repro]]
