---
type: case-design
date: 2026-12-03
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, launchd, multi-agent, review]
aliases: [ephemeral runners on Mac mini, leaving Ubicloud to save money, fresh VM for every CI job, dead runner auto retry removed, review keeps finding race bugs]
status: solved
publish: true
---
# One-job OrbStack clones for CI and the rescue mechanism that was removed

On 2026-12-03 the most expensive CI jobs of the private repository `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` moved from Ubicloud back to my own Mac mini, with each job running in an OrbStack clone that's deleted afterwards. What I'd asked for was done quickly, but most of the time went into a recovery mechanism the lead had added on its own, which cancelled and re-ran the whole workflow run when a clone died mid-job. It was deleted in the end, so now the service only deletes the machine, GitHub fails the job and a person re-runs it on Ubicloud. The rescue cost about four hours of fix-and-review rounds.

A LaunchAgent service (a macOS background service started at user login) keeps three slots. Each slot registers a one-job ([[JIT]]) runner, clones a stopped OrbStack template, runs one job and is deleted. The service publishes its free-slot count in a repository variable, and a `Pick runners` step in `ci.yml` routes only the first attempt of same-repository, human-opened [[PR|PRs]] to free slots. Every re-run and every push to `main` stays on Ubicloud. [[PR]] ▒▒▒▒▒▒▒▒ merged as `▒▒▒▒▒▒▒▒▒▒▒▒` and the follow-up ▒▒▒▒▒▒▒▒ as `▒▒▒▒▒▒▒▒▒▒▒▒`.

Three review rounds each found new race bugs in the rescue. Only after I asked why it was taking so long did the lead check how actions-runner-controller and similar projects handle a lost runner, and none of them write to workflow runs. So the rescue was deleted and the service rebuilt as a single-writer loop.

![In rounds 2 to 4 the service inferred a lost job from lagging lists and cancelled and re-ran the run itself; the shipped service only deletes the machine, GitHub fails the job, and a person's re-run lands on Ubicloud.](../../Diagrams/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue.lost-job.svg)

## Background and constraints

Since 2026-12-01 every CI job had run on Ubicloud, a third-party provider of hosted GitHub Actions runners. The four old Mac mini runners were online but idle, because the two repository variables that routed jobs to them had been cleared on 12/01 (the API does not show who cleared them or why). An audit of the Ubicloud bill, done by a subagent over 553 job logs, gave these numbers. The lead spot-checked four of them, not all:

| Item | Value |
| --- | --- |
| One CI run after the 12/01 changes | about $0.123 at the premium price in use then |
| Largest item | the three SQLite test shards, about $76 a month |
| Projected monthly CI bill | about $177, plus about $11 for deploy and review workflows |
| Daily spend | about $0.2 before 11/12; $10.45 on 12/02 alone (standard price; premium is 1.6x) |
| Machine family in all 553 sampled logs | `VM Family: premium` |

The earlier self-hosted setup is in [[2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]] and [[2026-10-26-self-hosted-ci-on-shared-mac-mini]]. By December it was four persistent runners, `mac-mini-r1` to `r4`, in one OrbStack machine `ci-runner`. They shared one `/tmp` (a 26 GB tmpfs, `PrivateTmp=no`), one Docker daemon, one pnpm store and one pip cache. `/tmp` filled up on 12/01, and 160 leftover Docker volumes had built up before that.

These were my conditions, translated.

1. Leave the Mac mini enough headroom that it does not lag.
2. Always clean up; the disk is small.
3. Move only the jobs that save the most. Later: more jobs may move "if it is done the best way".

The lead turned those into a budget for the worker, which was claude2, a second Claude Code account running Opus.

| Limit | Value |
| --- | --- |
| CPU and memory | at most 9 vCPU and 18 GB across all CI machines, enforced by OrbStack's per-machine limits; OrbStack's global settings and the other project's `kairo-ci` machine untouched |
| Disk floor | below 60 GB free on the host, publish zero slots and stop cloning |
| Templates kept | current and one previous |
| Cleanup | the clone is deleted after success, failure, cancellation, timeout or a service restart |
| Credentials | runner registration through the owner's existing `gh` login at run time; no token in a file, a clone or a log |

The Mac mini has 18 cores, 48 GB of memory and a 460 GB disk, about 228 GB free at the start.

## Candidate options

### Option A, persistent runners with a cleanup hook

This one keeps `r1` to `r4`, cleans `_work`, the job's temp directory and its containers and volumes in a runner hook, and gives each service `PrivateTmp`. It's about half a day of work. But it only cleans up and doesn't isolate anything, so the Docker daemon and the package stores stay shared, and whatever the hook misses keeps piling up. GitHub's own cleanup example sits on the job-started hook and warns against using the job-completed hook for anything that interrupts the runner.

### Option B, one clone per job

Here a stopped template has the tools installed and dependencies warmed, and for each slot the service runs `orbctl clone` on it, starts a one-job runner and deletes the clone afterwards. Every job gets a fresh `/tmp`, Docker daemon and work directory, as on Ubicloud. GitHub's documentation recommends this: "GitHub recommends implementing autoscaling with ephemeral self-hosted runners; autoscaling with persistent self-hosted runners is not recommended." Clone-per-job on a Mac mini is a common model (Tartelet, Cilicon, ephemerd), though those use Tart or Apple's Virtualization framework.

The cost is that no maintained tool does this with OrbStack, so the service had to be written. `orbctl clone` pauses its source, which means the template has to be a separate stopped machine. OrbStack machines also share one kernel, and the OrbStack documentation says they "aren't a full security boundary". Commercial use needs an OrbStack Pro licence.

### Option C, another hosted provider

The lead compared per-minute prices for 2 vCPU Linux runners. Ubicloud standard ($0.00125) was already among the cheapest, while Blacksmith and WarpBuild were $0.004 and GitHub's own runners $0.006. A third provider would save $4 to $6 a month at the cost of another GitHub App with read access to the code. The one job worth moving was the Claude review workflow, about 1,958 minutes a month, which went to GitHub-hosted `ubuntu-latest` and the plan's included minutes (December so far: $0.84 gross, $0 billed).

## Decision

The plan became Option B, with jobs allocated one by one in order of savings and PostgreSQL left on Ubicloud. Option A keeps the shared Docker daemon and stores, which is where the `/tmp` and volume incidents came from, and Option C saves almost nothing.

The allocation order is SQLite 1, 2, 3, `Web + Server`, `Deploy scripts`, `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`. A front-end-only PR runs no API shards, and with whole-run routing the slots would sit idle on exactly the runs where `Web + Server` and the smoke test still cost money on Ubicloud.

The slot size was measured on one SQLite shard before it was fixed:

| Slot | Result |
| --- | --- |
| 2 vCPU / 4.5 GiB, `-n 4` | 2 timing tests failed |
| 2 vCPU / 4.5 GiB, `-n 2` | SQLite passed; the PostgreSQL job filled 4.5 GiB, took 709 s and had 3 failures |
| 3 vCPU / 6 GiB | shard passed in 182 to 184 s; PostgreSQL still filled 6 GiB and 6 concurrent-process tests failed |

So the budget became 3 slots of 3 vCPU / 6 GiB / 24 GiB, and PostgreSQL, whose database lives in memory, stays on Ubicloud.

Durations of the eligible jobs on clones against the Ubicloud median at the time (premium machines):

| Job | Clone online | On clone | Ubicloud median |
| --- | --- | --- | --- |
| SQLite 1 / 2 / 3 | 3.3 to 4.9 s | 301 to 352 s | 326 to 338 s |
| `Web + Server` | 3.5 to 3.7 s | 214 to 271 s | 448 s |
| Smoke | 3.4 to 3.7 s | 285 to 286 s | 466 s |
| `Deploy scripts` | 3.4 to 3.5 s | 110 to 135 s | 204 s |

A simulation over the last 150 runs put the saving at about $69 a month. At peak the three slots are full and 83% of runs send at least one job to Ubicloud.

Separately, Ubicloud's premium runners were turned off on the evening of 12/02. Two full runs on standard machines took about as long as before (`Web + Server` 312 to 389 s against 448 s, PostgreSQL 440 to 537 s against 437 s) at a 37.5% lower price, so it stayed off.

## Module breakdown

| Unit | Role |
| --- | --- |
| `deploy/ci-mini/ci_mini.py` | the service; run by a LaunchAgent with the system Python 3.9, standard library only |
| `provision-template.sh`, `warm-template.sh` | build the template: Docker with `postgres:16-alpine`, the Actions runner, Python 3.12 in the tool cache, Chromium's libraries, every wheel in `main`'s `requirements.lock` |
| `install.sh` | copies the files to `~/Library/Application Support/▒▒▒▒▒▒▒▒▒▒▒▒/` and loads the LaunchAgent; the service never runs files from a checkout; `uninstall` is repeatable and checks what is left |
| `CI_MINI_SLOTS` | repository variable `<epoch> <free slots>` |
| `Pick runners` in `ci.yml` | reads the variable once per run and writes a job-to-label map |

Inside `ci_mini.py`, after the rebuild:

- `Service.tick` is the only writer. It makes every decision once per second from the current views.
- `Life` is one state machine per machine, from creation until the machine and its registration are both observed gone.
- `gh`, `orbctl` and the log follower run in threads. A thread only posts its result back to a queue, stamped with the monotonic time the step started.
- `machines_since` is the single freshness check. Every decision that reads the machine list goes through it, so an old or failed listing cannot overturn newer evidence.

```python
def machines_since(self, since, strict=True):
    """The machine list if one was taken after since (or at it, unless strict), else None.

    Every decision that reads the machine list goes through here."""
```

An idle slot is retired only by asking GitHub. The service sends `DELETE` on the runner registration and reads the answer:

| GitHub answer | Meaning | Action |
| --- | --- | --- |
| success or 404 | registration gone; the runner can no longer take a job | delete the machine |
| 422 | the runner has a job | keep the clone; it runs to the end |
| anything else | unknown | ask again in 10 s |

A machine being deleted stays as a tombstone, which means it holds its slot until OrbStack lists it as gone, and the delete is re-sent every 10 s. A failed delete therefore can never let a fourth machine start. A template build, and any `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒-*` machine that is not the recorded, stopped template, also holds a slot until it is gone. A busy slot is ended only by a watchdog at 30 minutes (the longest routed `timeout-minutes`, 25, plus 5).

## Data flow

The service publishes `<epoch> <free>` when the count changes and at least every 30 s. A slot counts as free only after its runner logged `Listening`, and only while the latest successful registration poll was taken after that, is at most 60 s old, and shows the runner online and idle.

`Pick runners` accepts the value only on attempt 1 of a `pull_request` run from the same repository whose author is not a bot, only in the exact format `^(0|[1-9][0-9]{0,9})\ ([0-3])$`, and only while the advert's age is in `[-30 s, 75 s)`. It hands out the free slots in priority order among the jobs the path filter selected. Each routed job checks the attempt again in its own `runs-on`, so a re-run lands on Ubicloud even if GitHub reuses the first attempt's output:

```yaml
runs-on: ${{ github.run_attempt == 1 && fromJSON(needs.changes.outputs.runners || '{}').web || 'ubicloud-standard-4' }}
```

Pushes to `main` never use slots. A job stuck on a clone would hold the whole run, and the dev deploy waits for that run to succeed.

A slot's life:

```text
provisioning -> starting -> idle -> busy -> deleting
                               \-> draining -> retiring -> deleting   (DELETE: gone or 404)
                                                       \-> busy        (DELETE: 422)
starting: not listening after 180 s -> draining
idle: unhealthy host, registration offline or missing in two polls, machine stopped,
      runner exited -> draining
```

A slot taken out of the advert keeps serving for 150 s after the last advert that counted it. That's the 75 s advert window, plus the 30 s clock-skew allowance in the workflow, plus 45 s for a routed job to reach GitHub's queue. From `Pick runners` reading the advert to the job being queued took at most 9 s in three measured runs. An advert whose publish failed may still have reached GitHub, so its slots drain from the moment it was sent.

## The wrong turn: an automatic rescue

### How it came in

Round 1 took two hours and delivered what was asked: one job per machine, deleted after use, within the budget. The PR was green and three slots were live. The worker's report listed one known defect: when the service crashed mid-job, the clone was cleaned up but GitHub still showed the job in progress 14 minutes later, and it had to be cancelled by hand. The first other-vendor review (Gemini) reported the same thing among 13 findings, that a clone dying mid-job left a required check in progress for about 14 to 15 minutes.

The lead judged that a stuck required check blocks everyone's merge and should be handled automatically. The round-2 brief told the worker to make the service cancel such a run and re-run it on Ubicloud. Commit `▒▒▒▒▒▒▒▒▒▒▒▒` added it, and by round 4 it had grown into a chain: cancel the run, force-cancel after 60 s, call `rerun-failed-jobs`, keep a `rescues.json` file, scan for jobs, skip runs that a newer run had superseded. The code was multi-threaded, and every decision in it read GitHub state that lags by seconds to minutes.

### Three rounds of race bugs

| UTC, 12/03 | Event |
| --- | --- |
| 01:18 | implementation handed to claude2 |
| about 03:16 | round 1 done: PR green, 3 slots live |
| 03:41 | first review (Gemini Carbon): 13 findings, including the job left in progress |
| 03:45 | round 2 starts with the rescue in its brief |
| 05:10 | two reviews of round 2 (Claude Opus through the agy CLI, Gemini Carbon): 4 blockers. A rescue cancels the whole run, and on a push to `main` the deploy reads "CI failed"; a stale machine list kills a healthy or busy slot; branch names with `#` or `+` break the newer-run lookup; jobs queued while the service is unhealthy wait up to 24 h |
| 06:13 | recheck of round 3: 3 blocking ordering defects. A job that finished normally but whose registration still read busy for a few seconds was "rescued", cancelling a healthy run; a failed scan marked a job as handled, so a truly lost job was never re-run; a retire racing a slot start left a runner process unsupervised |
| 06:23 to 06:25 | the owner asks how long it will take, then why it takes so long |
| 06:26 | the owner: whenever a problem shows up, look up how good projects do it, and run several in parallel |
| 06:30 | a read-only Codex (Astra) audit of round 3: 17 blocking interleavings and 4 suggestions, most in the rescue path; the main loop could cancel a job that was running normally, and after a restart it could cancel a re-run that had already moved to Ubicloud |
| 06:37 | the three research reports are back |
| 06:39 | decision: remove the rescue, rebuild the service as a single-writer loop |

When I asked "why so long", the lead's own answer was that round 1 had finished the request in two hours, and the four hours after it had gone into the rescue it had added, whose complexity it had underestimated.

### What established projects do

Three questions went out in parallel at 06:27. A Codex session with web search looked at how mature projects handle a runner that dies mid-job, an agy (Gemini) session looked at fallback between self-hosted and hosted runners, and a Claude subagent looked at how such daemons are structured.

| Source | Behaviour |
| --- | --- |
| actions-runner-controller (ARC), github-aws-runners, GARM, Actuated, Cirrus/Orchard, myshoes | replace runner capacity and let GitHub settle the job; none cancels or re-runs workflow runs |
| RunsOn, and the ARC add-on Spotter | re-run only after a positively identified Spot interruption and a finished, failed attempt |
| GitHub | a job assigned to a runner that never picks it up goes back to the queue after 60 s; a job whose runner disappears fails after about ten minutes (observed, not a published guarantee); a job whose label matches no runner waits up to 24 h; there is no queue timeout and no fallback `runs-on`; `timeout-minutes` does not count queued time; `GITHUB_TOKEN` gets 403 on the runners API |
| Controller design | one reconcile loop as the only writer, a state machine per resource, timestamps on every observation, tombstones for resources being deleted |

The initial design had done this research for the clone-per-job model. The recovery path added in round 2 got none.

### The replacement

The service now writes to GitHub Actions in only two places: runner registrations and the `CI_MINI_SLOTS` variable. A test fails the build if the source mentions any run-level endpoint:

```python
def test_source_never_writes_to_a_workflow_run(self):
    source = (ROOT / "deploy/ci-mini/ci_mini.py").read_text()
    for endpoint in (r"/cancel", r"force-cancel", r"rerun", r"/jobs\b",
                     r"actions/runs", r"actions/workflows", r"rescue"):
        self.assertIsNone(re.search(endpoint, source, re.IGNORECASE), endpoint)
```

When a clone dies mid-job, the service logs `lost job ... on runner ...` and deletes the machine, whose tombstone holds the slot. GitHub fails the job, a person clicks Re-run failed jobs (`gh run rerun <run-id> --failed`), and attempt 2 fails the `runs-on` guard and runs on Ubicloud. Measured in run `▒▒▒▒▒▒▒▒▒▒▒▒`: the SQLite (2) clone was stopped at 07:27:49Z, GitHub failed the job at 07:37:35Z (9 min 41 s later), the re-run at 07:40:37Z started on `ubicloud-standard-4` at 07:40:59Z and passed at 07:46:45Z.

I asked during this episode that at the first sign of trouble someone look up how established projects solve it, in parallel with the work, and that's now a standing rule. See [[look-up-prior-art-before-designing-job-recovery]].

## Found only by running it

The first one was launchd's stop deadline. With three idle slots, `launchctl bootout` got the process SIGKILLed at 60 s, although the plist set `ExitTimeOut` to 300. This was observed on this host on 2026-12-03, and no Apple documentation for it was found. A stop now only tries to withdraw the advert and exits within 40 s of the signal, and every clone stays for the next start, `sweep` or `uninstall`. If the withdrawal doesn't reach GitHub, the last advert stays usable for up to 105 s after it was published (75 s plus the 30 s skew allowance).

The second was that the runner died with its session. OrbStack ends the session's process group when the launch command returns, so a runner started in the background ended with it. The launch now detaches the runner with `setsid -f`, writes its output to `~/runner.log` inside the clone and returns only after the first line is written. The service follows that file and replays it from the start after a restart, so a restart doesn't interrupt a running job.

The third was that a slow clone looked like an unhealthy host. The round-7 pre-push check found that a clone taking longer than about 50 s made the host look unhealthy, a bug that had been there since round 5, and it was fixed with a test before the merge.

Live scenarios (UTC, 12/03). The first four ran on the rebuilt round-5 code, the reinstalls on rounds 6 and 7:

| Scenario | Result |
| --- | --- |
| Normal PR run `▒▒▒▒▒▒▒▒▒▒▒▒` | SQLite 1 to 3 started on clones at 07:20:23Z and passed at 07:25:28 to 33Z, about 305 s each |
| Service restart with three busy slots | `launchctl kickstart -k` at 07:21:46Z; the old instance exited at once, the new one adopted the 3 busy slots within 2 s (job names from the replayed logs), and all three shards passed at 07:25Z |
| Clone stopped mid-job | the run above, 9 min 41 s until GitHub failed the job; the tombstone released the slot 6 s after that |
| Disk floor with one idle and one busy slot, run `▒▒▒▒▒▒▒▒▒▒▒▒` | floor written at 07:38:36Z and `<epoch> 0` published in the same second; the idle clone retired through `DELETE` at 07:40:00Z; both busy jobs passed (07:42:27Z, 07:43:08Z) |
| Reinstall, round 6 (08:29:36Z) and round 7 (09:07:14Z) | old instance withdrew the advert and exited within 1 s; the new one adopted 3 idle clones, kept them 150 s, retired them through `DELETE` and brought up 3 new ones |

## Review that converged

### Two full reviews of the rebuilt service

The rebuild (head `▒▒▒▒▒▒▒▒▒▒▒▒`) went to two reviewers from different vendors. Codex (Astra) in a fresh context returned 18 blocking findings and 10 suggestions, and Gemini (Carbon) returned 4 and 6. All 65 tests at that head passed, so the problems were in orderings the tests did not cover. The findings both reviewers shared:

- collecting diagnostics before a delete could hang, so the machine was never deleted;
- an interrupted template build did not count as a slot, so a fourth machine could run;
- OrbStack not yet running at start was read as an empty machine list, so idle runners were unregistered;
- the end of a template rebuild was judged on an older machine list, so every idle slot was withdrawn;
- a late poll result could move a job's start time backwards and get its machine deleted as the job began.

Four of the findings fixed in ▒▒▒▒▒▒▒▒ were the same flaw, a decision taken from an observation older than the event: the last three above, and a clone started while a machine list was still in flight. The fix put that check in one function, `machines_since`, and routed every such decision through it.

### Triage instead of another open round

To merge the same night, the 28 + 10 findings were sorted three ways:

| Bucket | Count | Where |
| --- | --- | --- |
| Bites in ordinary operation | 12 | fixed in ▒▒▒▒▒▒▒▒ |
| Hardening (log line caps, thread start failure, `0600` log files, per-slot bookkeeping, `sweep` verification and others) | 10 | follow-up ▒▒▒▒▒▒▒▒ |
| Accepted | 9 | written into ▒▒▒▒▒▒▒▒'s risk section |

The accepted items include clones being left after a stop until the next start, and the JIT config being visible in the guest's process arguments (that's GitHub's own `run.sh --jitconfig` interface, it's single-use and the machine is deleted afterwards). A job also has root inside its own clone, the service gives up on a registration GitHub still reports busy 30 minutes after its machine is gone, the busy watchdog restarts its clock when a job is adopted, and a 404 would be read as "deleted" if the account ever lost permission. The bar for accepting was the worst case. Anything left costs at most one job that a person re-runs onto Ubicloud, or up to three clones and two templates on disk until the next start, and one `launchctl bootout` returns new runs to Ubicloud within 105 s. Live evidence for round 6 was cut to a reinstall and one normal PR run.

### Bounded rechecks

The re-review after round 6 was a closed list, not a new open review: for each listed condition, "holds", "does not hold" or "regression", with the code sequence that shows it. Codex (Astra) still found six points:

1. a stop signal after which an in-flight runner list could still trigger an unregister;
2. an `orbctl list` that exits 0 with empty stdout, read as "no machines";
3. a late rebuild check about a replaced template starting a second build;
4. the drain measured from the start of the tick rather than from the publish, so the effective drain could be 138 s instead of 150 s;
5. a template build dispatched while OrbStack was down (a regression);
6. three doc sentences, one of which told the operator to wait for a state `sweep` never reaches.

Point 3 had stayed hidden because the test fixture for templates suppressed the periodic rebuild check, which was the path under test. Point 2's test injected events and never went through the list parsing. See [[test-fixture-must-not-suppress-the-path-under-test]].

After round 7 (`▒▒▒▒▒▒▒▒▒▒▒▒`), Gemini returned `ALL HOLD`. Codex returned one residual: a SIGTERM landing inside `Service.dispatch`, between its `stop_signal` check and the line that records the task, still lets one unregister or delete go out. It was accepted. It cannot be told apart from a signal that arrives an instant after the dispatch, and the design already tolerates that case, because a stop does not wait for in-flight deletes and the next start adopts or removes what is left. Codex also ran each new test against the previous commit: 6 of 7 failed there, and the seventh asserted a log line the old code already wrote.

The method is written up in [[triage-review-findings-then-recheck-a-closed-list]].

## End state

| Item | Value |
| --- | --- |
| ▒▒▒▒▒▒▒▒ | merged 2026-12-03 09:35Z as `▒▒▒▒▒▒▒▒▒▒▒▒` |
| ▒▒▒▒▒▒▒▒ | merged 2026-12-03 18:21Z as `▒▒▒▒▒▒▒▒▒▒▒▒`; 11 commits, one per item |
| Tests | `unittest discover -s deploy/tests -p 'test_ci*.py'`: 103 on Python 3.12 and on `/usr/bin/python3` 3.9 (85 before ▒▒▒▒▒▒▒▒) |
| Host | runs the merged code (installed `ci_mini.py` hash equal to `main`'s); 3 idle clones and 2 templates; about 236 GiB free; OrbStack data 22.6 GiB |
| Clone isolation | no `/Users` or `/mnt/mac`; `mac uname -a` fails with `dial: no such file or directory` |
| Clone limits | `cpu.max` = `300000 100000`, `memory.max` = 6 GiB; writes stop at exactly 24 GiB |
| Disk use | templates 2.6 GB each; idle clone 16 kB to 8.9 MB; peak about 760 MB on a SQLite shard, 4.9 GB on the smoke test |
| Host load, three shards at once | CPU 28 to 65% idle, `memory_pressure` 81 to 82% free |
| Old setup | `ci-runner` machine (15.6 GB), registrations `mac-mini-r1..r4`, variable `CI_RUNNER_HEARTBEAT` and its token deleted |

One open quirk: `nproc` inside a clone reports 14 CPUs while the quota is 3, so tools that size their parallelism from `nproc` oversubscribe. The SQLite shards run in about 300 s on clones, so it was left as is.

Operator commands:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒.ci-mini.plist   # start
launchctl bootout gui/$(id -u)/com.▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒.ci-mini                                 # stop
/usr/bin/python3 "$HOME/Library/Application Support/▒▒▒▒▒▒▒▒▒▒▒▒/bin/ci_mini.py" sweep    # after a stop: delete clones now
gh run rerun <run-id> --failed                                                            # a job lost on a clone
bash deploy/ci-mini/install.sh uninstall                                                  # remove for good
```

## Out of scope (YAGNI)

- There's no automatic recovery of lost or queued jobs. A person re-runs a lost job, and a job queued while the host is off is cancelled and re-run, so both land on Ubicloud.
- PostgreSQL doesn't run on a clone, because its in-memory database doesn't fit 6 GiB.
- Pushes to `main`, re-runs, bot and fork PRs stay on Ubicloud. The repository is private and fork workflows are disabled at repository and organisation level.
- A third CI provider would only save $4 to $6 a month.
- I haven't deleted `scripts/run-in-private-netns.sh`, although CI no longer calls it. The trigger for deleting it is no `ERR_NETWORK_CHANGED` from the smoke test on clones within two weeks of the merge.

## Lessons and small tricks

Before I build a recovery mechanism that writes to someone else's system (here, workflow runs), I'd look up what the established projects in that space do, and here all of them leave the job's outcome to GitHub. [[look-up-prior-art-before-designing-job-recovery]]

When review keeps finding new bugs, it's time to triage the findings once (fix now, follow-up, accept with a written risk) and make the next review a closed checklist. [[triage-review-findings-then-recheck-a-closed-list]]

A test fixture that switches off a background path also hides the bugs in that path. [[test-fixture-must-not-suppress-the-path-under-test]]

I'd rather ask the authority directly than infer from lagging lists, and here one `DELETE` on a runner registration answers either "idle and now gone" or "busy".

A resource that's being deleted keeps its slot until it's observed gone, so a failed delete never makes room for a new one.

Workflows that already read an advert may still route a job to a slot after it's withdrawn, so the slot has to keep serving for the whole window, which is the advert lifetime, clock skew and queue time.

Under launchd, I'd plan the stop path for 60 s on this host, whatever `ExitTimeOut` says ([[config-on-disk-is-not-config-in-effect]]).

## Related

- [[2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]] (the first self-hosted setup this replaced)
- [[2026-10-26-self-hosted-ci-on-shared-mac-mini]] (the shared Mac mini and its runner budget)
- [[2026-10-24-plaid-item-removal-retry-after-verification]] (another design where each review round found a flaw in the last fix)
- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] (parallel workers and independent reviews)
- [[2026-06-19-teardown-by-prefix-instead-of-exact-name]] (the cleanup side: `uninstall` deletes by `▒▒▒▒▒▒▒▒-` prefix and checks what remains)
- [[look-up-prior-art-before-designing-job-recovery]] · [[test-fixture-must-not-suppress-the-path-under-test]] · [[triage-review-findings-then-recheck-a-closed-list]]
- [[CI-CD]] · [[PR]] · [[JIT]] · [[e2e]]
