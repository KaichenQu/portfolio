---
type: case-debug
date: 2026-12-20
tags: [debug, backend, db, postgres, alembic, pytest, ci]
aliases: [flaky deadlock detected, alembic downgrade lock conflict, passes locally fails in CI, background dispatcher takes locks, DROP TABLE AccessExclusiveLock]
status: solved
publish: true
---
# Migration round-trip test deadlocks only on slow CI

A PostgreSQL test passed every time on my machine and then failed in [[CI-CD|CI]] with a deadlock, which is two transactions each waiting for a lock the other one holds. The [[PR]] being tested had just added a background thread that reads from the database, so I suspected that first, but it wasn't involved at all.

The real cause is in the test itself. It downgrades the database schema to an older version while the application is still running. The application has a background loop, the dispatcher, which does its first round of work 2.0 s after start, and that round locks two tables in the opposite order to the downgrade. Locally the test is over in about 1.3 s, before the first round, so only a slow CI machine ever gets that far. The deadlock was already on the main branch, and the fix is to stop the dispatcher before the downgrade.

## Symptom

```
sqlalchemy.exc.OperationalError: (psycopg.errors.DeadlockDetected) deadlock detected
DETAIL:  Process 6028 waits for AccessExclusiveLock on relation 337233 of database 16384; blocked by process 6031.
Process 6031 waits for AccessShareLock on relation 338945 of database 16384; blocked by process 6028.
1 failed, 3297 passed in 949.11s (0:15:49)
```

The error came out of the downgrade of a migration that already existed, not the one the PR adds. Just running the test doesn't reproduce it locally. It passed 25 times in a loop, taking 1.23-1.65 s each time.

## Cause

I started with the PR's own thread. It reads a file's inventory after an upload, and my guess was that it held a shared lock on a table the downgrade wanted for itself. I had no evidence yet, so I didn't re-run the job, because a green re-run would have hidden a real defect. I gave the question to a subagent and asked it to bring back three things: evidence of who the other connection was, a local reproduction, and the smallest fix.

It turned out that thread can't run in this test at all. The test setup switches off the feature it depends on, and the PR itself had added a fixture that stubs out the call that hands the thread its work, to keep it out of other tests' cleanup.

Next came the two relation numbers in the error. The subagent matched them to the table of executions and the table of FloEFD runs, and the command it used wasn't recorded. The PR touches neither table. So the other process had to be something that reads the runs table while it already holds a lock on the executions table.

That's the dispatcher. It waits 2.0 s and then starts a round, and the FloEFD part of the round begins with one statement that repairs old marks:

```sql
UPDATE wf_executions SET status = 'bound', recovery_reason = NULL
WHERE status = 'recovery_needed' AND ... AND EXISTS (SELECT run_id FROM task_floefd_runs WHERE ...)
```

PostgreSQL locks the executions table first and the runs table second. The downgrade goes the other way, inside one transaction. It drops an index on the runs table, which locks that table exclusively, and then drops the table itself, which needs an exclusive lock on the executions table too, because a foreign key points there.

![The dispatcher's update holds the executions table and waits for the runs table, while the downgrade holds the runs table and waits for the executions table.](../../Diagrams/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.lock-cycle.svg)

| Process | Holds | Waits for |
| --- | --- | --- |
| Dispatcher, running the update | `RowExclusiveLock` on `wf_executions` | `AccessShareLock` on `task_floefd_runs` |
| Downgrade, after `DROP INDEX` | `AccessExclusiveLock` on `task_floefd_runs` | `AccessExclusiveLock` on `wf_executions` for `DROP TABLE` |

To confirm it, a scratch test made the downgrade sleep for 3 s between dropping the index and dropping the table, and printed the locks while it waited. That deadlocked every time, on the PR and on the plain main branch, and the other process was that same update. So the failure was there before the PR.

For the two to overlap, the test has to still be alive when the first round starts at 2.0 s, and that only happens on a slow machine. How long the test took on CI wasn't recorded, so "it ran past 2 s there" is inferred from the deadlock. It's also why the failure always looked like it belonged to whichever PR was in CI at the time.

## Fix

Only the tests changed, by 17 added lines. A new helper tells the dispatcher to stop and waits until it has, and it's called before the downgrade in this test and in one other that had the same exposure. Two tests already stopped the dispatcher this way, so the helper just copies them. With the dispatcher stopped the scratch test passed, and on the next push all three PostgreSQL shards passed.

I left the product code alone because real deploys never run this interleaving. The deploy script stops both services before it upgrades the schema, and a rollback restores a database snapshot instead of running a downgrade. The customer-package deploy scripts weren't checked.

One related path was flagged but not reproduced. The PR's own migration holds an exclusive lock on the tasks table during its downgrade, which could meet another dispatcher query. The same helper covers it.

## Lessons

A failure in a PR's CI run isn't yet a failure of the PR. My first guess here was that it was, but the error named two tables the PR doesn't touch, and if I'd mapped the numbers to table names first I would have skipped the wrong hypothesis.

Don't re-run a failure nobody has explained yet. A re-run would very likely have passed, and the deadlock would have stayed on the main branch.

A test that changes the schema under a running application has to stop the application's background loops first. The version of this lesson written for agents is [[stop-background-loops-before-migrating-under-a-live-test-app]].

A timing bug that won't reproduce can be forced by sleeping between the two lock acquisitions and listing the locks during the sleep. Running the same forced test on the base branch then tells you whether the change under review caused it. The method is written up in [[widen-the-race-window-to-reproduce-a-timing-bug]].

## References

- The fix merged with PR #1465
- The helper is `stop_background_pumps` in `tests/test_step_prediction.py`; the second caller is in `tests/test_step_volume.py`
- The dispatcher loop is in `services/execution_dispatcher.py`, and the update is in `pump` in `services/task_floefd_runs.py`
- The downgrade is in `20261213_0553_task_floefd_registrations_and_runs.py`
- The sleep was added by patching `alembic.ddl.impl.DefaultImpl.drop_index`, and the lock list is `pg_locks` joined to `pg_stat_activity`

## Related

- [[widen-the-race-window-to-reproduce-a-timing-bug]]
- [[stop-background-loops-before-migrating-under-a-live-test-app]]
- [[reproduce-before-fixing-verify-after]]
- [[2026-11-05-requests-hang-then-fail-in-500-batches]]
- [[2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
- [[repro]]
