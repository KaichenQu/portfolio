---
type: pattern
date: 2026-06-20
tags: [debug, method]
aliases: [where to add print statements, debug without a debugger, what to log]
---
# Log placement

Adding log lines is the most basic and most effective debugging tool there is, but in the wrong place they don't help at all. I put them at the boundaries first, where data goes into or comes out of a function, a call or a loop, and print the actual values, which shows the step where the data starts going wrong.

![Logging before and after a boundary with the same request ID shows where a value changed.](../Diagrams/log-placement.boundary-values.svg)

## When to use
When you can't attach a debugger (production, async, concurrent, or scheduled jobs), or you want to narrow the range quickly.

## How
I put them at boundaries first, meaning function entry and exit, before and after calls that cross a module or the network, and loop entry and exit, to find the hop where the data starts going wrong. I log the actual values. A bare "got here" doesn't help, so I print the content, type and length of the key variables, because many bugs come down to the value not being what I thought it was.

It helps to log in pairs, `before X = ...` / `after X = ...`, so I can see at a glance which step corrupted it, which is really [[binary-search-fault-localization|binary search fault localization]] in disguise. In async or concurrent code each line needs an id (request id, task id), or else the interleaved logs make cause and effect unreadable.

I go from coarse to fine, a few major boundaries first and then denser logging once I've narrowed it to a section.

## Why it works
A bug usually means that the actual state somewhere doesn't match the state I have in my head. Logging puts what I assumed next to what happened, and the hop where the two diverge is the prime suspect.

## Caveats / counterexamples
Remember to remove temporary log lines when you're done, or move them to debug level, so they don't pollute production logs. And I don't scatter log lines everywhere from the start. I work out which hypothesis I'm testing before adding them.

## Source cases
- [[debugging-and-design-method]]

## Related
- [[systematic-troubleshooting]]
- [[binary-search-fault-localization]]
