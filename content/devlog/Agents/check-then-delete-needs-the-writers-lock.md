---
type: agent-lesson
date: 2026-12-25
tags: [frontend, concurrency, http]
aliases: [two tabs delete uploaded file, TOCTOU between HEAD and DELETE, cancel upload race]
---
# A check and a delete sent as two requests need the writer's lock

**Mistake**: an upload page asked the server whether an upload was complete (HEAD) and then deleted it (DELETE) with no lock across the two. A second tab with the same file finished in between, showed "done", and lost the file.

**Root cause**: the lock guarded uploading but not cancelling, so the answer to HEAD was stale by the time DELETE arrived.

**Rule going forward**:
- Hold the same lock the competing writer holds across both requests.
- Wait in line for it. `ifAvailable` with a timed retry turns a lock released a moment ago into a delay on every call.
- Test with the first response delayed, so the second tab can finish inside the gap.
- A browser lock does not cover a request still in flight after its tab dies. Have the server refuse the destructive call if that loss matters.

**Source**: ▒▒▒▒▒▒▒▒
