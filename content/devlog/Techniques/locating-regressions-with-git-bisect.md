---
type: pattern
date: 2026-06-20
tags: [debug, git, method]
aliases: [which commit broke it, worked before now broken, find bad commit]
---
# Locating regressions with git bisect

When a feature that used to work is now broken (a [[regression]]), I let git find the commit that broke it. I give `git bisect` one commit that works and one that doesn't. It checks out the commit halfway between them, I say whether that one is good or bad, and it halves the range again until it can name the first bad commit. It's [[binary-search-fault-localization|binary search fault localization]] applied to the git history, and it takes only a few steps.

![Git runs the same test at each midpoint until it can report the first bad commit.](../Diagrams/locating-regressions-with-git-bisect.automated-judge.svg)

## Trigger scenario

It fits when the last version worked, the current one doesn't, and a command or a fixed set of steps can tell good from bad.

## Procedure

By hand:

```bash
git bisect start
git bisect bad                 # current (bad)
git bisect good <old-good-commit>  # last known-good version
# git automatically checks out the midpoint; test it, then:
git bisect good   # or bad
# repeat until it reports the first bad commit
git bisect reset  # done, back to the original branch
```

Automatically, which is the least effort when a script can make the judgment:

```bash
git bisect start <bad> <good>
git bisect run <test-cmd>   # script exit code 0=good, nonzero=bad, range 1-124
git bisect reset
```

## Underlying mechanism

Instead of looking through hundreds of commits, I only need about log2(N) judgments. In automatic mode I write one command that can tell good from bad, and everything else runs on its own.

## Caveats

If some commits in the middle don't build, skip them with `git bisect skip`. The judgment also needs to be stable, because a bug that comes and goes will make bisect point at the wrong commit.

And finding the commit is only the first step, since I still have to pin down which line in it caused the problem.

## Source cases

- [[debugging-and-design-method]]

## Related

- [[binary-search-fault-localization]]
- [[bisect]]
- [[regression]]
- [[git]]
