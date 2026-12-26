---
type: case-design
date: 2026-10-26
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, playwright]
aliases: [GitHub Actions locked for billing, ran out of free CI minutes, second runner VM on mac mini, keep deploy secrets off self-hosted, CI jobs fail with zero steps]
status: wip
publish: true
---
# Moving a locked GitHub Actions pipeline onto a shared Mac mini

On 2026-10-26 every automated test run (CI) of a trading desk app failed within seconds, without executing a single step. The code wasn't the problem. A payment had failed, GitHub had locked my account, and every job on the machines it rents out had stopped.

The tests moved to a Mac mini, into a virtual machine of their own, and the full browser suite went from 17.8 minutes to 4.1 with more tests in it. The deploy jobs stayed on GitHub's machines, so that the production credentials never sit on a computer shared with another repository. The price is that deploys still fail until the billing is fixed. The first full run on the Mac mini also found 11 failures that had got in while the tests were locked out.

![Tests run in a virtual machine on the Mac mini, while deployment stays on GitHub's machines and fails because of the billing lock.](../../Diagrams/2026-10-26-self-hosted-ci-on-shared-mac-mini.lanes.svg)

## Background

The lock first showed up as a failure with no obvious cause:

```text
run fails in 1 to 3 seconds, zero steps executed
```

A run with zero steps never reached the code, so the cause was in the account. GitHub gave this reason:

```text
recent account payments have failed or your spending limit needs to be increased
```

October's usage shows where the free allowance of 2000 minutes a month went. Pull requests alone used more than that.

| | Runs in October | Minutes | One run |
| --- | --- | --- | --- |
| Pull requests, short set of tests | 200 | 2020 | 11 min |
| Pushes to the main branch, full set | 105 | 1908 | 23 min |

The Mac mini was already in use. It ran the tests of another repository in a virtual machine ([[2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]]), with six runners, which are the programs that pick up test jobs. All its virtual machines share one memory pool of 24 GB, out of the machine's 48 GB.

## Options

A reviewer from another vendor, Codex, was asked to attack the migration plan. It approved the plan with four changes, and each one replaced a part of the draft. The draft itself isn't on record, so I've reconstructed that column from what the four changes reversed.

| | Draft | After the review (picked) |
| --- | --- | --- |
| Where the tests run | Inside the other repository's virtual machine | In a new virtual machine with its own user and its own Docker |
| The other repository's runners | All six stay | Cut to two, with a memory limit |
| Deploy jobs | Move to the Mac mini too | Stay on GitHub's machines |
| Full tests on the main branch | Replaced by the nightly run | Kept |

The draft needed no new virtual machine and moved everything at once. Memory and credentials decided against it. The six existing runners had peaked at 3.6, 5.2, 3.6, 5.3, 0.2 and 5.5 GB, which oversold the shared 24 GB pool, so the number of runners had to come from those peaks. And with deploys left where they were, the production credentials stay off the Mac mini.

The nightly run couldn't stand in for the full tests, because it had failed on each of the last two nights.

## Result

| | Before, on GitHub | After, on the Mac mini |
| --- | --- | --- |
| Pull request | 11 min, whole run | 3 min 25 s and 3 min 32 s, test job only |
| Main branch, full tests | 23 min, whole run | 5 min 12 s and 5 min 13 s, test job only |
| Browser tests in the full set | 611 tests in 17.8 min | 639 tests in 4.1 min |

The first two rows don't compare exactly, because the times before are for whole runs and the times after are only for the test job. The browser tests can be compared directly.

The Mac mini's memory is now divided like this:

| | Runners | CPU cores | Memory |
| --- | --- | --- | --- |
| New virtual machine for this app | 1 | 4 | 8 GB |
| The other repository's virtual machine | 2 | 4 | 12 GB |
| Databases and a team bot in Docker | 0 | 2 | 3 GB |

It took four runs to get the tests passing on the new machine, and two of them failed:

- The Python that GitHub's setup step installs didn't work in the processes the tests start. The machine's own Python did.
- The Go cache sat inside the checked-out code and was read-only, so the next run couldn't clean it up. GitHub's machines start clean every time, but this one keeps its work directory between runs. The cache moved to the home directory.

## Failures on the main branch

The first full run on the main branch after the move found failures that had got in during the lock:

```text
618 passed, 11 failed, 5.2 min
```

They came from one pull request, merged earlier the same day while every run was failing at zero steps. It had moved the search form into the watchlist panel, and after that two inputs carried the same label, "stock symbol". Separately, the test data of three trading-note tests returned a 503 error.

The only change to the product was a rename. The input that adds to the watchlist is now called "Symbol to add to watchlist". After the fix was merged, the full tests on the main branch passed, with 630 browser tests.

## Open items

- I didn't fix the billing as part of this, since that step is mine as the account owner. Until it's done, the API in production stays at the version it was on, and the frontend is deployed by hand.
- The nightly run was left alone. Its first run on the Mac mini was scheduled for after this work.

## Lessons

When a run fails in seconds with zero steps, check the account and the billing before reading the workflow. The run never reached the code.

Size runners from measured memory peaks against the pool they share. The six runners' peaks oversold the 24 GB pool, and two capped runners replaced them.

Keep deploy jobs and the production credentials they hold off a shared machine. The price is that they still depend on GitHub's billing, which here meant a deploy that failed in 2 s.

Don't let a check that's already failing stand in for another one. The nightly run had been red for two nights, so the main branch kept its full tests.

Run the full tests first thing when CI comes back. Merging while it's down builds up [[regression|regressions]], and here the first run found 11 failures from one earlier pull request.

On your own runner, keep tool caches out of the checked-out code and prefer the machine's own interpreter. The work directory survives between runs, and here a cache left inside it and an interpreter installed by a setup step each failed a run.

## References

- The move: `kairotrade-desk` PR #110
- The pull request behind the 11 failures: PR #108; the fix: PR #111
- Later run used for the timings: PR #113
- The Python failure: `setup-python`, missing `LD_LIBRARY_PATH`
- The three tests' failing request: `/api/bars`
- The Go cache: from `.cache/go-mod` to `$HOME/.cache/kairo-go`
- `cancel-in-progress` is on for pull requests only, so a push to `main` is never cancelled halfway

## Related

- [[2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]] (the earlier virtual machine on the same Mac mini)
- [[CI-CD|CI/CD]] · [[PR]] · [[Playwright]] · [[regression]] · [[e2e]]
