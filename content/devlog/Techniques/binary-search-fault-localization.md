---
type: pattern
date: 2026-06-20
tags: [debug, method]
aliases: [find which hop is broken, divide and conquer debugging, halve the search space, narrow down the bug]
---
# Binary search fault localization

When I don't know which segment of a long chain a problem is in, I cut it in half, check whether the problem is in the first half or the second, and keep halving.

![A midpoint observation divides the frontend-to-database path so the next probe can focus on the suspect half.](../Diagrams/binary-search-fault-localization.half-range.svg)

## When to use
- A problem somewhere along a long chain: a request goes frontend → gateway → service → DB, and you don't know which hop is broken.
- A large block of code where you don't know which line introduced the problem.
- A span of history where you don't know which commit introduced the regression (this is [[bisect]]).
- A large config or input where you don't know which part triggers the bug.

## How
1. Find one point that's definitely "good" and one that's definitely "bad."
2. Insert an observation point in the middle (a log line, a breakpoint, `curl`-ing an intermediate node, commenting out half the code).
3. Check whether the problem falls in the first half or the second, and discard the half without the problem.
4. Repeat until the range is small enough to spot at a glance.

## Why it works
Each cut halves the range, so N segments only take about log2(N) steps. Finding a regression among 100 commits takes just 7 steps, which is an order of magnitude faster than checking them one by one.

## Caveats / counterexamples
This assumes the problem is monotonic, meaning it's stably bad past some point. If it's intermittent or doesn't reproduce reliably, binary search will misjudge, so I stabilize the repro first. The good/bad criterion also has to stay consistent, or the search will drift off course.

## Source cases
- [[debugging-and-design-method]]

## Related
- [[systematic-troubleshooting]]
- [[locating-regressions-with-git-bisect]]
- [[bisect]]
