---
type: agent-lesson
date: 2026-12-20
tags: [testing, db, postgres, migrations, concurrency]
aliases: [migration test deadlocks on CI, dispatcher running during downgrade, drop table while app queries]
---
# Stop the app's background loops before a test migrates the schema under it

**Mistake**: a migration round-trip test called `command.downgrade(...)` while the test client's application was still running. The application's dispatcher ticks 2.0 s after start and runs `UPDATE wf_executions ... EXISTS (SELECT ... FROM task_floefd_runs)`; the downgrade drops an index on `task_floefd_runs` and then the table, which needs `wf_executions` through a foreign key. Locally the test ends in 1.23-1.65 s and never meets the tick; on a slow CI shard it deadlocked. The first suspect was the PR in CI, which had added a background DB reader; that reader was disabled in the test by config and by an autouse fixture.

**Root cause**: two transactions took the same two table locks in opposite orders, and the test let them overlap whenever it outlived the dispatcher's first interval. The failure depended on runner speed, so it showed up on whichever PR was in CI at the time.

**Rule going forward**:
- In a test that runs DDL or an Alembic upgrade or downgrade against a database a live app uses, stop the app's background loops first: set its stop event and await the loop task (here `stop_background_pumps(client)` in `tests/test_step_prediction.py`).
- On `deadlock detected`, map both relation OIDs in the `DETAIL` line to table names before forming a hypothesis. Tables the change does not touch point away from the change.
- Do not re-run a red job to see whether it goes green. Force the interleaving with a sleep between the two lock acquisitions, and run the forced test on the base branch as well.

**Source**: [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
