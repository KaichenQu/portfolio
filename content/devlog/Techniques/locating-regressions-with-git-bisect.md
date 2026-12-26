---
type: pattern
date: 2026-06-20
tags: [debug, git, method]
aliases: [which commit broke it, worked before now broken, find bad commit]
---
# Locating regressions with git bisect

When a feature that used to work is now broken (a [[regression]]), I apply [[binary-search-fault-localization|binary search fault localization]] to the git history, and bisect narrows it down to the commit that introduced the problem in just a few steps.

![Git bisect run applies the same test at each midpoint until it can report the first bad commit.](../Diagrams/locating-regressions-with-git-bisect.automated-judge.svg)

## When to use
"It worked in the last version, now it's broken," and you can write a command or a set of steps that judges good vs. bad.

## How
Manual:
```bash
git bisect start
git bisect bad                 # current (bad)
git bisect good <old-good-commit>  # last known-good version
# git automatically checks out the midpoint; test it, then:
git bisect good   # or bad
# repeat until it reports the first bad commit
git bisect reset  # done, back to the original branch
```

Automatic (least effort when you have a reproducible judge script):
```bash
git bisect start <bad> <good>
git bisect run <test-cmd>   # script exit code 0=good, nonzero=bad, range 1-124
git bisect reset
```

## Why it works
Instead of looking through hundreds of commits, I only need about log2(N) judgments. In automatic mode I write one command that can tell good from bad, and everything else runs on its own.

## Caveats / counterexamples
If some commits in the middle don't build, skip them with `git bisect skip`. The judgment also needs to be stable, because a flaky bug will make bisect point at the wrong commit.

And finding the commit is only the first step, since I still have to pin down which line in it caused the problem.

## Source cases
- [[debugging-and-design-method]]

## Related
- [[binary-search-fault-localization]]
- [[bisect]]
- [[regression]]
- [[git]]
