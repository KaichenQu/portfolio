---
type: trick
date: 2026-06-20
tags: [debug]
aliases: [confirm the bug is really fixed, reliable repro first, was it just flaky]
---
# Reproduce before fixing, verify with the same steps after

Before I touch any code, I confirm I can reliably trigger the bug ([[repro]]). After the fix, I run through the exact same steps again to confirm it went from broken to working.

![Repeating the exact reproduction makes the two observations comparable: the bug appears before the fix and the same path works after it.](../Diagrams/reproduce-before-fixing-verify-after.same-steps.svg)

I don't skip this, because without it you can't tell whether you fixed the bug or it was just intermittent to begin with.

## Related
- [[systematic-troubleshooting]]
- [[repro]]
