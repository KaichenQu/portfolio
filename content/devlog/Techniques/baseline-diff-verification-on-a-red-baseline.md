---
type: pattern
date: 2026-11-11
tags: [verification, refactoring, ci-cd, method]
aliases: [tests already failing before refactor, prove nothing broke, compare failures before and after, refactor with broken tests]
---
# Baseline-diff verification on a red baseline

I want to show that a change broke nothing, but some checks were already failing before I touched the code. Getting everything green can't be the proof then, so I compare with the starting point, the baseline. I run every check once on the code as it was, then run the same script after every commit, and look at whether the same things fail in the same way.

![When the same checks fail in the same way before and after a change, that's evidence the behaviour didn't change.](../Diagrams/baseline-diff-verification-on-a-red-baseline.comparison.svg)

## Trigger scenario

A refactor, a cleanup or any change that must not alter behaviour, on a machine where the untouched code already has red checks: failing tests, a missing browser, or a sandbox that breaks some suites. Requiring green would mean fixing those failures first, which changes behaviour itself and is outside the task.

## Procedure

1. On the baseline commit, run every check and keep one log each, with its exit status and how long it took. Also save what a comparison needs: the names of the failing tests, the warnings without their line numbers, and the names and sizes of the built files.
2. After each commit, run the same script into a fresh directory. If the script changes, run the baseline again.
3. Compare with a script and not by eye. It prints one SAME or DIFF line per check:

```text
== web unit tests
web failure list SAME
== lint warnings (base new)
249 249
lint warning set SAME (line numbers ignored)
```

4. Any DIFF stops the next commit. Explain it first, and then either revert the commit or show that the difference is noise.
5. A check that could be noise, such as a test that's sensitive to load or a build that isn't repeatable, is run again alone, or the baseline is built several times, before the change is blamed or excused.

## Underlying mechanism

A failing check still tells you which tests fail, how many warnings there are and which files the build writes. If the change has no effect, all of that stays the same. I compare the full failure list as well as the exit status, because a commit can fix one failure and break another while the exit status stays 1.

## Caveats and counterexamples

The comparison is only as good as the baseline's repeatability, so I build the baseline three to five times before trusting file sizes or hashes. If the outputs alternate, I compare against the set of baseline outputs ([[check-build-determinism-before-comparing-bundle-bytes]]). I also strip line numbers from warnings before comparing them, or an unrelated edit higher up the file shows as a new warning.

A check that never ran on the baseline has nothing to compare against, so I record it as "not run at baseline" and don't count its pass. Checks the local machine can't run, because a backend or a database is missing, aren't covered, and I say so in the result.

CI can disagree with the local baseline in either direction. In the source case CI passed tests that failed locally, and the local baseline is still what the change is compared against.

## Related

- [[reproduce-before-fixing-verify-after]]
- [[locating-regressions-with-git-bisect]]
- [[CI-CD]]
