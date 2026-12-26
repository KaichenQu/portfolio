---
type: trick
date: 2026-06-20
tags: [debug]
aliases: [comment out half the code, find crashing line without debugger, which line throws]
---
# Comment-out bisection to quickly locate a crash

When a large block of code throws and I can't pinpoint where, I comment out the second half and run it. If it still crashes the bug is in the first half, and if it doesn't, it's in the second. Then I repeat on whichever half fails, and two or three rounds narrow it to a handful of lines.

![Rerunning after commenting out the second half of a crashing block tells which half still contains the fault.](../Diagrams/comment-bisection-to-locate-a-crash.crash-half.svg)

It's the crudest but fastest way of applying [[binary-search-fault-localization]], and it doesn't need a debugger.

## Related
- [[binary-search-fault-localization]]
