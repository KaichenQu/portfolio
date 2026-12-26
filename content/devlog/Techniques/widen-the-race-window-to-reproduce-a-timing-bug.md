---
type: trick
date: 2026-12-20
tags: [debug, concurrency, db, postgres, testing]
aliases: [reproduce a deadlock reliably, add sleep to trigger race, flaky only on slow CI]
---
# Widen the race window to reproduce a timing bug

When a deadlock or race shows up once on a slow machine and never locally, I don't loop the test hoping to hit it. I find the two steps the other party has to land between, and I hold the first party there with a sleep. The window goes from milliseconds to seconds and the failure becomes deterministic ([[repro]]).

For a PostgreSQL deadlock the two steps are the two moments where the first party takes a lock. I patch the call that sits between them so that it sleeps, then prints who holds which lock, and only then carries on. The scratch file from the source case was not kept, so the code below is a sketch.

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

The printed rows show which query the other process was running, and that's how I find out who it is. The `deadlock detected` error doesn't say.

Then run the same forced test twice more.

- on the base branch without the change under review, to see whether the change caused it;
- with the proposed fix, where it must pass with the window still held open.

## Related
- [[reproduce-before-fixing-verify-after]]
- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[repro]]
