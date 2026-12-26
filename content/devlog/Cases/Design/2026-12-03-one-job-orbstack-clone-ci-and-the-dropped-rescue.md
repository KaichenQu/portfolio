---
type: case-design
date: 2026-12-03
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, launchd, multi-agent, review]
aliases: [ephemeral runners on Mac mini, leaving Ubicloud to save money, fresh VM for every CI job, dead runner auto retry removed, review keeps finding race bugs]
status: solved
publish: true
---
# One-job OrbStack clones for CI and the rescue mechanism that was removed

On 2026-12-03 the most expensive automatic checks of a private repository moved back to my own Mac mini. They had been running on Ubicloud, a company that hosts machines for GitHub Actions. Each job now gets a fresh Linux machine in OrbStack, cloned from a prepared one and deleted afterwards. A simulation over the last 150 runs put the saving at about $69 a month.

What I'd asked for was done in two hours. About four more went into something I hadn't asked for: the lead agent added an automatic rescue that cancelled and re-ran the whole run when a clone died mid-job, and three review rounds each found new timing bugs in it. When I asked why it was taking so long, the lead looked up how actions-runner-controller and similar projects handle a lost machine, and none of them writes to the run. So the rescue was deleted. Now the service only deletes the machine, GitHub fails the job, and a person re-runs it on Ubicloud.

![With the rescue, the service guessed that a job was lost and re-ran it itself; the shipped version only deletes the machine and leaves the rest to GitHub and a person.](../../Diagrams/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue.lost-job.svg)

## Method

The bill was projected at about $177 a month, and its largest item was the three parts of the SQLite test suite, about $76. A subagent took these numbers from 553 job logs, and the lead spot-checked four of them, not all.

I set three conditions. The Mac mini must keep enough headroom that it doesn't lag, everything must be cleaned up because the disk is small, and only the jobs that save the most should move. Later I added that more jobs could move if it was done the best way. The lead turned them into a budget of at most 9 vCPU and 18 GB of memory, on a machine with 18 cores and 48 GB. After a trial on one part of the SQLite tests, that became three slots of 3 vCPU, 6 GiB of memory and 24 GiB of disk each. Below 60 GB of free disk the service offers no slots.

1. A background service on the Mac mini keeps the three slots. For each one it clones a stopped template that has the tools and dependencies installed, and starts a runner on it, which is the program that takes jobs from GitHub. This one accepts a single job.
2. The clone is deleted after the job, whether it passed, failed, was cancelled or timed out.
3. The service publishes how many slots are free. The workflow reads that number once per run and gives the slots to the jobs that save the most. Everything else goes to Ubicloud.
4. Only the first attempt of a pull request that a person opened from the same repository, not from a fork, can use a slot. Re-runs stay on Ubicloud. So do pushes to the main branch, because a job stuck on a clone would hold up the deploy that waits for that run.

The PostgreSQL tests stayed on Ubicloud. Their database lives in memory, and in the trial they filled all 6 GiB and 6 tests failed.

## Result

| Job | On a clone | Ubicloud median (premium machines) |
| --- | --- | --- |
| SQLite tests, each of 3 parts | 301 to 352 s | 326 to 338 s |
| Web and server | 214 to 271 s | 448 s |
| Full-stack smoke test | 285 to 286 s | 466 s |
| Deploy scripts | 110 to 135 s | 204 s |

A clone is online in 3.3 to 4.9 s. A simulation over the last 150 runs put the saving at about $69 a month. At peak the three slots are full, and 83% of runs send at least one job to Ubicloud.

Two failures were tried on the live service, running the round-5 code and not the version that was merged in the end. When it was restarted with three busy slots, the new instance took them over within 2 s and all three jobs passed. When a clone was stopped mid-job, GitHub failed the job 9 min 41 s later, and the re-run passed on Ubicloud.

Separately, Ubicloud's more expensive premium machines were turned off. Two full runs on standard machines took about as long at a 37.5% lower price.

## Options

| | A: permanent runners with a cleanup step | B: one clone per job (picked) | C: another hosted provider |
| --- | --- | --- | --- |
| Gain | About half a day of work | Every job starts clean, as on Ubicloud | $4 to $6 a month |
| Cost | Docker and the package stores stay shared, and whatever the cleanup misses piles up | No maintained tool does it with OrbStack, so the service had to be written; commercial use needs an OrbStack Pro licence | One more GitHub App that can read the code |

B won because the shared parts in A are where the earlier incidents came from. The four old runners shared one temp directory and one Docker, the temp directory had filled up on 12/01, and 160 leftover Docker volumes had built up before that. GitHub's documentation also recommends one-job runners over permanent ones for autoscaling. C saves almost nothing. The one job worth moving there was the Claude review workflow, which went to GitHub's own runners and the plan's included minutes.

B has a limit. OrbStack machines share one kernel, and its documentation says they "aren't a full security boundary".

## The dropped rescue

The first round had one known defect. When the service crashed mid-job, the clone was cleaned up, but GitHub still showed the job in progress 14 minutes later. The first outside review reported the same thing. The lead judged that a stuck required check blocks everyone's merge, and told the worker agent to have the service cancel such a run and re-run it on Ubicloud.

By round 4 that had grown into a chain: cancel, force-cancel after 60 s, re-run, keep a record on disk, skip runs that a newer one had replaced. It ran in several threads, and every decision read GitHub state that lags by seconds to minutes. The reviews kept finding cases like these:

- A job that had finished normally still read as busy for a few seconds, so it was "rescued" and a healthy run was cancelled.
- A failed scan marked a job as handled, so a job that was really lost was never re-run.
- On a push to the main branch, the rescue cancelled the whole run and the deploy read that as a failed check.

I asked how long it would take, then why it was taking so long, and then said to look up how good projects do it whenever a problem shows up. Three research questions went out in parallel.

| Who | What they do when a runner disappears |
| --- | --- |
| actions-runner-controller, GARM, Actuated and similar projects | Replace the machine and let GitHub settle the job |
| RunsOn and Spotter | Re-run, but only after a confirmed Spot interruption and a finished, failed attempt |
| GitHub itself | Fails the job after about ten minutes (observed, not a published guarantee) |

The clone-per-job design had been researched this way at the start, but the rescue added in round 2 got no such look.

The service was then rebuilt around one loop that makes every decision, once a second. Slow calls run in threads and only report back. It no longer writes to workflow runs at all, and a test fails if the source mentions one of those endpoints. To retire an idle slot it asks GitHub to remove the runner: if GitHub says the runner is gone, the machine is deleted, and if GitHub refuses because the runner has a job, the machine stays. A machine being deleted keeps its slot until it's seen to be gone, so a failed delete can't let a fourth one start.

Lost and queued jobs aren't recovered automatically. A person re-runs them.

## Review and live bugs

Two reviewers from different vendors read the rebuilt service. Codex returned 18 blocking findings and 10 suggestions, Gemini 4 and 6, while all 65 tests passed, so the problems were in orderings the tests didn't cover. Four of the findings that got fixed were the same flaw, a decision taken from an observation older than the event. That check now lives in one function that every such decision goes through.

To merge the same night, the findings were sorted once:

| Bucket | Count | Where it went |
| --- | --- | --- |
| Bites in ordinary operation | 12 | Fixed before the merge |
| Hardening | 10 | A follow-up, merged the same day |
| Accepted | 9 | Written down as risks |

The bar for accepting was the worst case: one job that a person re-runs, or up to three clones and two templates left on disk until the next start.

The next review was a closed list, where each condition got "holds", "does not hold" or "regression". Codex still found six points. One had stayed hidden because the test setup switched off the very check under test. After one more round Gemini said everything held, and Codex left one small timing gap, which was accepted because the design already tolerates it.

Three more bugs showed up only by running it:

- macOS killed the service 60 s after a stop request, although its configuration allowed 300. This was observed on this machine, and no Apple documentation for it was found. A stop now finishes within 40 s and leaves the clones for the next start.
- The runner died as soon as the command that launched it returned, because OrbStack ends everything in that session. It's now detached from the session.
- A clone that took longer than about 50 s made the whole host look unhealthy. The check before the last push found it, and it was fixed with a test before the merge.

One quirk is still open. Tools inside a clone see 14 CPUs while the quota is 3, so they can start too many workers. The SQLite tests run in about 300 s anyway, so it was left as is.

## Lessons

Look up how established projects do it before building a recovery mechanism that writes to someone else's system. Here actions-runner-controller and the projects like it leave the job's outcome to GitHub, and the two that do re-run wait for a confirmed Spot interruption and a finished, failed attempt. The rescue added without that look cost about four hours. It's now a standing rule to look this up at the first sign of trouble, in parallel with the work.

When review keeps finding new bugs, sort the findings once into fix now, later and accept, and make the next review a closed list. That's what was done here to merge the same night.

A test setup that switches off a background path also hides the bugs in that path. One of the six late findings sat behind exactly that.

Ask the system that knows instead of inferring from lagging lists. One request to remove a runner answers either "idle and now gone" or "busy".

A slot taken out of the published count has to keep serving for a while, because a workflow may have read the old number already. Here that's 150 s: 75 s for the number's lifetime, 30 s for clock differences and 45 s for the job to reach the queue.

## References

- The change: PR ▒▒▒▒▒▒▒▒, merged as `▒▒▒▒▒▒▒▒▒▒▒▒`; the follow-up: PR ▒▒▒▒▒▒▒▒, merged as `▒▒▒▒▒▒▒▒▒▒▒▒`
- The service: `deploy/ci-mini/ci_mini.py`, installed by `install.sh`; the freshness check is `machines_since`
- Slot count: repository variable `CI_MINI_SLOTS`, read by the `Pick runners` step in `ci.yml`
- Re-running a lost job: `gh run rerun <run-id> --failed`
- Stopping the service: `launchctl bootout`; the setting that didn't hold is `ExitTimeOut`
- Detaching the runner: `setsid -f`
- CPU count inside a clone: `nproc`

## Related

- [[2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]] (the first self-hosted setup this replaced)
- [[2026-10-26-self-hosted-ci-on-shared-mac-mini]] (the shared Mac mini and its runner budget)
- [[2026-10-24-plaid-item-removal-retry-after-verification]] (another design where each review round found a flaw in the last fix)
- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] (parallel workers and independent reviews)
- [[2026-06-19-teardown-by-prefix-instead-of-exact-name]] (the cleanup side: uninstalling deletes by name prefix and checks what remains)
- [[look-up-prior-art-before-designing-job-recovery]] · [[test-fixture-must-not-suppress-the-path-under-test]] · [[triage-review-findings-then-recheck-a-closed-list]]
- [[config-on-disk-is-not-config-in-effect]]
- [[CI-CD]] · [[PR]] · [[JIT]] · [[e2e]]
