---
type: pattern
date: 2026-06-20
tags: [design, method]
aliases: [how to split modules, file keeps growing, split by reason to change, where to cut services]
---
# Drawing module boundaries

When I break a system into small units at design time, the question I care most about is where to draw the boundary. I split by reason for change and don't force a split along technical layers, so things that change together stay together and unrelated things get separated.

![Code that changes for the same reason belongs inside one module, with callers depending on its public interface.](../Diagrams/drawing-module-boundaries.reason-to-change.svg)

## When to use
Any time you're splitting modules, files, or services. A file that keeps growing is usually a sign the boundary needs to be redrawn.

## How
For each unit, I first want clear answers to three questions.
1. What it does (its single responsibility, in one sentence).
2. How to use it (what its external interface looks like).
3. What it depends on.

Then I check the boundary against two criteria. The first is whether someone else can tell what it does without reading the implementation, and if they can't, the interface isn't designed well. The second is whether I can change its internals without affecting callers, and if I can't, the boundary is leaking implementation details.

## Why it works
A good boundary means you only need to hold one unit in your head at a time, so the blast radius of a change is contained and it's easy to test. In a system with bad boundaries, changing one thing breaks a bunch of others because implementation details leaked through the interface.

## Caveats / counterexamples
I don't abstract early for "might need it later" ([[yagni-and-designing-for-present-requirements|YAGNI and designing for present requirements]]), because boundaries grow out of real requirements and not out of guesses made in advance. The other extreme is no better, since splitting things too finely leaves nothing but glue code between units, so I stop at good enough.

## Source cases
- [[debugging-and-design-method]]

## Related
- [[yagni-and-designing-for-present-requirements]]
- [[ADR]]
