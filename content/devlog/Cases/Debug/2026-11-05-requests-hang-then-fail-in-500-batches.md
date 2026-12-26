---
type: case-debug
date: 2026-11-05
tags: [debug, backend, db, python, fastapi, sqlalchemy, sqlite]
aliases: [QueuePool limit reached, connection pool exhausted, thread pool deadlock, all API requests freeze, SQLite timeout under polling]
status: solved
publish: true
---
# Requests hang, then fail in batches of HTTP 500 every 30 s

On a trial environment that runs FastAPI on a file-backed SQLite database, every request hung and then failed in batches of HTTP 500, one batch every 30 seconds. Restarting the service didn't help, and even the version endpoint, which never touches the database, hung too.

The cause was a deadlock between two pools, the worker threads that run the code and the database connections that requests borrow. A request gives its connection back in a cleanup step at the end, and that step needs a worker thread, so once every thread is busy waiting for a connection, no connection can come back. Only the 30-second timeout broke the wait, and the browser's retries rebuilt it straight away. The fix removed the connection pool for file SQLite, so nobody waits for anyone else's cleanup, and stopped writing to the database on every poll.

## Symptom

It happened on 2026-11-05 between 01:34 and 01:45 UTC. The log said every connection was taken:

```
sqlalchemy.exc.TimeoutError: QueuePool limit of size 5 overflow 10 reached, connection timed out, timeout 30.00
```

The numbers involved:

| Item | Value |
| --- | --- |
| Worker threads | 40, the default |
| Database connections | 5 fixed + 10 overflow = 15 |
| Longest wait for a connection | 30 s |
| Polling | every browser tab, every 2 s, and each poll writes to the database |
| One write to disk | ~40 ms, an estimate and the only estimated value |
| Smallest burst that locks | 40 + 15 = 55 requests at once |

## Cause

Each request takes a worker thread three times: to run the route and borrow a connection, to validate the response, and to clean up and give the connection back. In between it releases its thread and queues for another. New requests and cleanups stand in the same queue, and threads are handed out in arrival order.

With 40 threads and 15 connections, a burst of 55 requests fills both:

1. The first 40 requests take all 40 threads, and 15 of them borrow the 15 connections.
2. Those 15 finish their route and release their threads. Their cleanups join the thread queue.
3. The 15 remaining requests of the burst arrived earlier, so they get the freed threads first, and then they wait for a connection.
4. Now 40 threads wait for a connection, and the 15 connections wait for cleanups that wait for a thread.

![All 40 worker threads are waiting for the 15 borrowed connections, and the cleanups that would return them are waiting for a worker thread.](../../Diagrams/2026-11-05-requests-hang-then-fail-in-500-batches.wait-cycle.svg)

A borrowed connection isn't a [[Lease]], it has no expiry, so the only way out is the timeout. After 30 seconds everyone still waiting fails and the whole batch returns HTTP 500. The browser retries the batch, which is another burst of the same size, so the system locks again.

![Thirty seconds later the waiting batch fails with HTTP 500, the browser sends the same burst again, and the lock comes back.](../../Diagrams/2026-11-05-requests-hang-then-fail-in-500-batches.relock-loop.svg)

There was also a write hidden in the read path. The permission check ran on every read request and recorded a last-trusted time, so every poll took SQLite's write lock and forced the write to disk. SQLite allows one writer at a time, so the polls queued for that lock while each kept its connection and its thread. That made every request hold both for longer, but in the model below it doesn't lock the system without a burst.

## Investigation

The source material records each decision and its evidence, but not the commands run between them.

The restart came first and didn't help. As the model later showed, a restart is itself a burst, because every client reconnects at once. Then the prediction concurrency went down from 20 to 1, only as a stopgap. On 11/06 at 06:25 UTC the system locked again with concurrency at 1, so concurrency wasn't the cause.

The log line pointed at the connection pool, but the version endpoint needs no connection and still hung, so the shortage wasn't only in connections. Counting how often each request needs a thread gave the three times above.

This wasn't reproduced on the live system. The reproduction is a small simulation with the same thread count, pool size, timeout and polling rate, and its point was to find which load locks the system:

| Load | Result in the model |
| --- | --- |
| Steady polling only, 1, 4 or 8 tabs, 120 s | never locks |
| One burst of 55 requests | all 40 threads held, all 15 connections out |
| The same, 125 s later | a batch of timeouts about every 30 s, still locked after the retries |
| Fix on, 8 tabs | threads near zero, no connection out, 1 write per 60 s, no timeouts |

Steady polling never locks it, but a burst of 55 or more does every time, and that matched the symptoms. So the trigger is a burst, which comes from a restart or from every tab reconnecting at the same moment, and concurrency 1 can't prevent one.

## Fix

It was deployed on 11/06 at 07:17 UTC.

| Change | Before | After |
| --- | --- | --- |
| Connections for file SQLite | a pool of 5 + 10, 30 s wait | no pool (`NullPool`), each request opens its own |
| How long SQLite waits for the write lock | 5 s | 30 s |
| Connections for PostgreSQL | not recorded | 10 + 30 = 40, no fewer than the 40 threads, 5 s wait |
| Permission check | write lock on every read | reads without a lock |
| Last-trusted time | written on every poll | written at most once per 60 s |

Without a pool, a connection opens when a request asks for one and closes in its cleanup. No request waits for another request's cleanup, so the cycle is broken. A writer now waits only as long as SQLite itself allows.

![Each request opens its own SQLite connection, so writers wait no longer than SQLite allows for its write lock.](../../Diagrams/2026-11-05-requests-hang-then-fail-in-500-batches.after-fix.svg)

After the fix the prediction concurrency went back from 1 to 20.

## Lessons

A pool that's refilled by work running on another pool can deadlock with it. Here connections came back only on worker threads. The way out is either to remove the pool, as was done for file SQLite, or to give it at least as many connections as there are threads, as the PostgreSQL pool now has.

A stopgap that works isn't evidence of the cause. Lowering concurrency from 20 to 1 was only a stopgap, and it took the recurrence at concurrency 1 to rule concurrency out.

If a route that never touches the database hangs, something besides the database has run out. The version endpoint hanging was the first sign that threads had run out as well as connections.

When there's no live [[repro]], a small model can stand in for one. Comparing steady load with a burst separated "too much traffic" from "a burst of a certain size", and the threshold of 40 + 15 came out of the model.

I'd check what a read path writes, because here a permission check that wrote to disk on every poll put every reader in the single-writer queue.

## References

- Fix: PR ▒▒▒▒
- Log and settings: `QueuePool`, `NullPool`, `pool_timeout` in SQLAlchemy
- The write on every poll: `policy()` updating `trial_installations.last_trusted_at` under `BEGIN IMMEDIATE`
- The endpoint that hung without a database: `GET /api/v1/version`
- Interactive explainers driven by the model: [the isometric figure](../../Diagrams/2026-11-05-requests-hang-then-fail-in-500-batches.isometric.html) and [the component flow](../../Diagrams/2026-11-05-requests-hang-then-fail-in-500-batches.flow.html), which needs a network connection

## Related

- [[reproduce-before-fixing-verify-after]]
- [[systematic-troubleshooting]]
- [[Lease]] · [[repro]] · [[PR]]
