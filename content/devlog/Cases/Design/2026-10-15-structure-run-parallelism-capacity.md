---
type: case-design
date: 2026-10-15
tags: [design, backend, concurrency, admission, cli, ops]
aliases: [raising concurrency broke all jobs, semaphore capacity stuck in database, env change ignored after first use, config changed error on every admission, set-capacity command for permit pool]
status: solved
publish: true
---
# Structure Run parallelism and pool capacity

The trial site runs CAD edits as jobs, and a setting says how many may run at once. Raising it from 1 to 2 made every new job fail. The server copies the limit into its database the first time it's used, so the changed setting no longer matched the stored number, and the server refused every job because of the mismatch.

I settled on a command that rewrites the stored number, and that refuses to while any job is still running. The same change corrected the queue position shown to people waiting, which has to count every slot. After that two jobs ran side by side in about 104 s each, against an estimated 195 s one after the other.

## Cause

A job has to get a permit before it starts and gives it back when it ends. There are as many permits as jobs allowed at once, and when all of them are out the next job queues.

With the trial authorization on, the number of permits is written to the database on first use. From then on it lives in two places, the setting and the stored row, and if they differ, every new job is turned away with this error:

```
EXECUTION_RESOURCE_CONFIG_CHANGED
```

So after one job had run with the limit at 1, setting it to 2 and restarting was enough to have the next two jobs rejected at once. Nothing in the system could change the stored row.

## Options

| | Change the setting and restart | A command that rewrites the stored number (picked) |
| --- | --- | --- |
| Effect | Every new job fails, because the stored row still holds the old number | The stored number changes, and the command prints it before and after |
| Cost | Nothing could change the stored number | One more step in the rollout |

The command only works while no permit is out. If a job holds one, the command fails and the stored number stays as it was, so no job ever runs against a pool whose size changed under it.

## Queue position

The page tells each waiting job how many are ahead of it. With several slots, a job can start before everything ahead of it has finished, so the count is:

```
runs_ahead = max(0, holding + older - (N - 1))
```

Going by the names, `holding` is the jobs running now, `older` is the ones queued earlier, and `N` is the number of slots. With two slots and two jobs running, the third job has 1 ahead of it and the fourth has 2. The third was measured on a real run. The fourth is covered by a unit test only.

## Result

![Two jobs run at the same time on two permits, and the third waits with one job counted ahead and starts when a permit is given back.](../../Diagrams/2026-10-15-structure-run-parallelism-capacity.queue-timeline.svg)

| With two slots | Time |
| --- | --- |
| Job A on its own | 98.0 s |
| Job A in parallel | 103.9 s |
| Job B in parallel | 104.0 s |
| A and B one after the other, estimated | 195 s |
| Wait between B ending and the third job starting | 0.35 s |

Running in parallel cost job A 5.9 s, and the two together finished in just over half the serial estimate. The lock that lets only one window edit a task still held while jobs ran side by side. A second window that tried to take over job A's task was refused, and its page there was read-only.

I ran the command on the trial server the same day, and it took the limit from 1 to 2. A later operations record from 10/17, passed on in a brief and not re-checked, lists it as raised from 2 to 4. The plan had been to look at a week of planning delays and timeouts before going to 3, and the records don't show that review.

I decided not to build an estimated waiting time, so the page shows the position only.

## Lessons

A limit that is stored on first use is database state. After that the setting only described what I wanted, and changing the real limit took a command that rewrites the row, because a restart left it alone.

Change the size of a permit pool only while it's empty. That is why the command refuses while a job is out.

A queue position has to take every slot into account. A job starts when the ones ahead of it leave a slot free, so the count subtracts the number of slots minus one.

Read parallel timings against both baselines. The time of a single run shows what sharing the machine costs each job, and the serial estimate shows what running in parallel gains.

## References

- The change: PR ▒▒▒▒
- The command: `trial_cli set-capacity --kind structure`, or `--kind prediction`
- Its refusal while a job holds a permit: `EXECUTION_RESOURCE_IN_USE`
- The stored number: table `execution_resource_pools`
- The refusal of a second editor: `409 TASK_EDIT_OCCUPIED`

## Related

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[yagni-and-designing-for-present-requirements]]
- [[Lease]] · [[PR]]
