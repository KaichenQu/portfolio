---
type: trick
date: 2026-06-20
tags: [debug]
aliases: [how to read a traceback, where was the error thrown, python vs js stack order]
---
# Read the last line of a stack trace first, then the first

Most people glance at the first line of an error and start guessing, but the bottom-most frame of the stack trace is usually where the error actually got thrown, and everything above it is just the call chain. So I read the last line first to find "where it was thrown," then work back up the chain to see "how execution got there."

![Find the throw site first: Python puts it at the bottom of the frames, while JavaScript lists it at the top.](../Diagrams/read-the-last-stack-trace-line-first.trace-order.svg)

Python gets closer to the root cause as you go down, while JS gets closer to the throw site as you go up (toward the first frame), so check which order you're looking at before you read the stack.

## Related
- [[systematic-troubleshooting]]
- Paired with the `explain-error-k` skill (explains errors using DeepSeek)
