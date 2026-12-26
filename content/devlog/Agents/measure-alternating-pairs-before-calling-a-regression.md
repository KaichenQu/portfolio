---
type: agent-lesson
date: 2026-12-25
tags: [testing, performance, verification]
aliases: [one run says it got slower, test timing differs between branches, false performance regression, slow test on a busy machine]
---
# Measure alternating pairs before calling something a regression

**Mistake**: one test run on a branch and one on main showed a first-render test at 7.3 s against 2.2 s, and the review said the change made the renderer three times slower. Six alternating pairs on the same machine then put both sides between 2.2 and 3.9 s. No code changed; the claim cost a round of investigation.

**Root cause**: one run per side on a machine that was running several agents' test suites. The first render also pays a one-time syntax highlighter load, and the two slow tests exceed their 5 s limit on main too when the machine is busy.

**Rule going forward**:
- Before calling something a regression, measure both sides several times, in alternating order, on the same machine.
- Say how many runs the claim rests on.

**Source**: [[2026-12-25-rewriting-seventy-notes-so-a-newcomer-can-follow-them]]. Same habit for build output: [[check-build-determinism-before-comparing-bundle-bytes]].
