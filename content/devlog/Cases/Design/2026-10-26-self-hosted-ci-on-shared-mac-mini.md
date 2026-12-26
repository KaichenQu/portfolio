---
type: case-design
date: 2026-10-26
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, playwright]
aliases: [GitHub Actions locked for billing, ran out of free CI minutes, second runner VM on mac mini, keep deploy secrets off self-hosted, CI jobs fail with zero steps]
status: wip
publish: true
---
# Moving a locked GitHub Actions pipeline onto a shared Mac mini

## Background and constraints

On 2026-10-26 every CI run for three [[PR|PRs]] and for `main` failed without executing a single step, because my GitHub account had been locked for a failed payment and every GitHub-hosted job had stopped. The tests moved to a self-hosted runner on a Mac mini. The deploy jobs didn't move, and they still fail.

A GitHub-hosted runner is a machine GitHub rents out per minute, and a self-hosted runner is GitHub's runner agent on a machine you own, which takes the jobs that ask for its label.

The repository is `kairotrade-desk`, a trading desk app with a Vite frontend and a Go API. Its CI has two tiers, which are named sets of tests, with a smoke tier on pull requests and a full tier on pushes to `main`.

The lock first showed up as a failure with no obvious cause:

```text
run fails in 1 to 3 seconds, zero steps executed
```

A run with zero steps never reached the code, so the cause was in the account. This is the lock reason GitHub gave:

```text
recent account payments have failed or your spending limit needs to be increased
```

October's usage shows where the free allowance went:

| Item | Value |
| --- | --- |
| Runs in October | 305 |
| Pull request runs | 200 runs, 2020 minutes |
| Push runs | 105 runs, 1908 minutes |
| Free allowance | 2000 minutes per month |
| One PR run, smoke tier | 11 min, of which [[Playwright]] 196 tests 6.2 min |
| One `main` push, full tier | 23 min, of which Playwright 611 tests 17.8 min |

Pull requests alone used more than the monthly allowance.

These were the hard constraints:

- The Mac mini is shared. It already runs the `ci-runner` VM for another repository, `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`, inside OrbStack, a macOS app that runs lightweight Linux machines. That setup, its isolation and its scripts are in [[2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]].
- All OrbStack VMs share one global memory pool of 24 GB, out of the machine's 48 GB.
- The billing problem was mine to fix, and it was still open when the work ended.

## Candidate options

Codex, as an adversarial reviewer from another vendor, reviewed the migration plan. Its verdict was `SHIP WITH CHANGES`, with four changes, and each one replaced a part of the draft.

### Option A, the draft

The draft ran the new runner inside the existing `ci-runner` VM, left the six `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` runners as they were, moved every job, deploys included, to the Mac mini, and let the nightly run stand in for the full tier on `main`. It needed no new VM and moved all the jobs at once. In exchange, two repositories would share one user and one Docker daemon, memory would be oversold (see below), production credentials would sit on the shared machine, and `main` would have no working full-tier gate.

The draft itself isn't on record, so I've reconstructed this option from what the four changes reversed.

### Option B, the reviewed plan

| Change | Content |
| --- | --- |
| 1 | Do not share `ci-runner`. Create a separate VM, `kairo-ci`, with its own user and its own Docker |
| 2 | The six `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` runners had historical memory peaks of 3.6, 5.2, 3.6, 5.3, 0.2 and 5.5 GB, which oversold the 24 GB pool. Cut them to 2 and set a limit |
| 3 | Keep the `deploy`, `vercel-settings` and `vercel` jobs on GitHub-hosted runners. Production credentials stay off the Mac mini |
| 4 | Keep the full tier on `main`. The nightly run had failed on each of the last two nights, so it cannot serve as the gate |
| Other | Keep `workers` at 2, keep the `integration/**` trigger, and turn on `cancel-in-progress` for pull requests only |

`cancel-in-progress` is a concurrency setting, so a new run in the same group cancels the older one that's still running. Because it's only on for pull requests, a push to `main` is never cancelled halfway.

## Decision

I went with option B. Tests run on a dedicated VM on the Mac mini, deploys stay on GitHub-hosted runners, and `main` keeps the full tier.

Memory and credentials decided it. The measured peaks oversold the shared 24 GB pool, so the runner count had to come from the peaks. And keeping deploys on GitHub-hosted runners keeps production credentials off the Mac mini.

The cost of change 3 shows in both `main` runs recorded since. The deploy job still depends on GitHub billing, so it'll keep failing until the account is fixed.

![Verification runs in the Mac mini VM, while deployment stays on GitHub-hosted workers and failed under the billing lock.](../../Diagrams/2026-10-26-self-hosted-ci-on-shared-mac-mini.lanes.svg)

## Module breakdown

The Mac mini after the change:

| Scope | Runners | CPU | Memory |
| --- | --- | --- | --- |
| OrbStack global pool (machine: 18 cores, 48 GB) | 3 | 10 cores | 24 GB |
| `kairo-ci` (Ubuntu 26.04 arm64, user `kairo`, runner `kairo1`, label `kairo-mac-mini`) | 1 | 4 | 8 GB |
| `ci-runner` (`▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`; `r1` and `r2` kept, `r3` to `r6` stopped) | 2 | 4 | 12 GB |
| Docker infrastructure (postgres, redis, mongo, mysql, a team bot) | 0 | 2 | 3 GB |

`kairo-ci` has its own user and its own Docker, so the VM separates the two repositories and they no longer share either one.

## Data flow

[[PR]] #110 (written by claude2, merged as `51ff5c3`) moved the test jobs, and it took four runs on `kairo1`:

| Run | Commit | Result | verify time | Cause |
| --- | --- | --- | --- | --- |
| `40448801349` | `acbc0bc` | failed | 47 s | the interpreter from `setup-python` lacked `LD_LIBRARY_PATH` inside test subprocesses |
| `40449760584` | `289d076` | passed | 4 min 24 s | the venv now uses the machine's own Python 3.14 |
| `40450404304` | `0f03ee6` | failed | 6 s | the repository's `.cache/go-mod` is read-only; checkout cannot clean it in the persistent work directory |
| `40450640862` | `a3451f8` | passed | 4 min 37 s | Go cache moved to `$HOME/.cache/kairo-go` |

The second failure comes from how self-hosted runners work, which is that the work directory persists between runs. A GitHub-hosted runner starts clean each time, but `kairo1` keeps whatever the last run left behind. The first failure came from the interpreter that `setup-python` installs, which didn't work in test subprocesses on this machine, while the machine's own Python did.

## Regressions found on main

The first full-tier run on `main` after the move found 11 failures that had got in while CI was locked.

```text
618 passed, 11 failed, 5.2 min
```

The cause was PR #108, merged earlier the same day while every Actions run was failing at zero steps. #108 moved the search form into the watchlist panel, and after that two inputs carried the same label, 「股票代码」 ("stock symbol"). Separately, the fixtures of three trading-note tests returned 503 for `/api/bars`.

PR #111 (written by Codex, merged as `8cbca84`) fixed it. The only product change was a rename, so the add-to-watchlist input is now 「添加自选代码」 / "Symbol to add to watchlist".

| Check | Result |
| --- | --- |
| Local, five changed test files | 87 passed |
| Local, full tier | 630 passed, 3 skipped |
| Unit tests | 218 passed |
| `tsc` | passed |
| PR CI on `kairo1` | verify passed, 212 s |
| `main` full tier after merge, run `40453063622` | verify passed, 313 s; Playwright 630 passed in 4.1 min; Go coverage 82.3% |
| `deploy` job in the same run | failed in 2 s (billing lock) |

## Durations before and after

| Run | Runner | Time |
| --- | --- | --- |
| PR, smoke tier, before | GitHub-hosted | 11 min (whole run) |
| `main`, full tier, before | GitHub-hosted | 23 min (whole run); Playwright 611 tests 17.8 min |
| PR #111 | `kairo1` | verify 212 s |
| `main` after #111, run `40453063622` | `kairo1` | verify 313 s; Playwright 630 tests 4.1 min |
| PR #113 (2026-10-27) | `kairo1` | verify 3 min 25 s |
| `main` after #113, run `40475446872` | `kairo1` | verify 5 min 12 s; Playwright 639 tests 4.1 min |

The "before" rows are whole runs and the "after" rows are only the verify job, so the two halves don't match exactly. The Playwright figures can be compared, though, and the full tier went from 17.8 min to 4.1 min with more tests.

On 2026-10-27 the `deploy` job of run `40475446872` again failed in 2 s on the billing lock. That feature was frontend-only, so nothing it shipped was waiting on that job.

## Out of scope (YAGNI)

I didn't fix GitHub billing as part of this, since that step is mine as the account owner. Until it's done, the Go API on production stays at `4f579e6`, and the frontend is deployed by hand with the Vercel CLI.

The nightly Playwright step was left alone too. It had failed on GitHub two nights in a row, and its first run on `kairo1` was scheduled for the next 03:00 UTC, after this work.

## Lessons and small tricks

A run that fails in 1 to 3 seconds with zero steps never reached your code, so I'd check the account and billing before reading the workflow.

Size runners from measured memory peaks, against the pool they share. The six `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` runners' peaks oversold the 24 GB pool, and two capped runners replaced them.

I'd keep deploy jobs, and the production credentials they hold, on GitHub-hosted runners and off a shared self-hosted machine. The price is that they still depend on hosted billing, which here showed up as a deploy failing in 2 s.

A gate that's already failing can't stand in for another one. The nightly had been red for two nights, so `main` kept its full tier.

Merging while CI is down builds up a backlog of [[regression|regressions]]. Run the full tier first thing when CI comes back. Here it found 11 failures from one earlier PR.

A self-hosted runner keeps its work directory, so tool caches belong under `$HOME` and not inside the checkout, and the machine's own interpreter is a safer pick than one a setup action unpacks.

## Related

- [[2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]] (the earlier `ci-runner` VM on the same Mac mini)
- [[CI-CD|CI/CD]] · [[PR]] · [[Playwright]] · [[regression]] · [[e2e]]
