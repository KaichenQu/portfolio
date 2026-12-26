---
type: trick
date: 2026-12-20
tags: [debug, concurrency, db, postgres, testing]
aliases: [reproduce a deadlock reliably, add sleep to trigger race, flaky only on slow CI]
---
# Widen the race window to reproduce a timing bug

When a deadlock or race shows up once on a slow machine and never locally, I don't loop the test hoping to hit it. I find the two steps the other party has to land between, and I hold the first party there with a sleep. The window goes from milliseconds to seconds and the failure becomes deterministic ([[repro]]).

For a PostgreSQL deadlock, patch the call that sits between the two lock acquisitions, sleep, and print who holds what before continuing. The scratch file from the source case was not kept, so the code below is a sketch.

```python
def held_drop_index(self, index, **kw):
    original(self, index, **kw)
    if index.name == "ix_task_floefd_run_dispatch":
        time.sleep(3)
        print(connection.exec_driver_sql(
            "SELECT l.pid, l.relation, c.relname, l.mode, l.granted, a.query "
            "FROM pg_locks l JOIN pg_stat_activity a USING (pid) "
            "LEFT JOIN pg_class c ON c.oid = l.relation"
        ).all())
```

The dump names the other process by its query text, which a `deadlock detected` message does not.

Then run the same forced test twice more.

- on the base branch without the change under review, to see whether the change caused it;
- with the proposed fix, where it must pass with the window still held open.

## Related
- [[reproduce-before-fixing-verify-after]]
- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[repro]]
