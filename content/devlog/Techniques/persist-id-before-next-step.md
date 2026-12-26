---
type: pattern
date: 2026-11-09
tags: [idempotency, recovery, frontend-state, workflow]
aliases: [page refresh mid upload, resume multi step requests, save server id in sessionStorage, orphaned objects after crash]
---
# Persist id before next step

Some jobs take a chain of requests, where each one needs the id that the server returned for the one before. If the page crashes or reloads between two of them, the client has to decide whether to pick the chain up again or abandon it, and it can only act on ids it still has.

So I save each id the server gives me before I send the request that depends on it, in storage that outlives the page's memory. The saved ids then tell the client the most the server can be holding. It can decide from its own storage whether to recover or give up, and it has to ask the server in only one case.

## Trigger scenario

The client drives the chain, each step needs an id from the previous step, and a crash or reload can land between any two steps.

## Steps

1. Before the first request, make an [[Idempotency key]], a unique value the client attaches so the server treats a retry as the same request. Fix the content of the request too, and save both. If saving fails, send nothing.
2. When a step returns an id, save it before sending the next step.
3. On a retry, use the saved keys and ids. Never make new ones.

![The id of one step is saved before the next request goes out, so after a crash the client can still find what the server created.](../Diagrams/persist-id-before-next-step.crash-window.svg)

## Mechanism

Every save happens before the request that could create something new, so what's in local storage always shows the most the server can hold.

| Saved locally | Most the server can hold |
| --- | --- |
| nothing | nothing |
| only the key | the object created by step 1 |
| the id from step k, but not from step k+1 | the object step k+1 creates, which does nothing until step k+2 uses its id |
| the final id | the finished object, recovered by that id |

The third row is the one case that needs a question to the server. If the response to step k+1 was lost, the server may hold an object the client never saw. Before giving up, I list what the server holds under the id from step k, and I don't assume there's nothing. If something there is still live, I take it back and carry the chain on with it.

![When a response is lost, listing what the server holds under the saved id shows whether to take an object back or give up.](../Diagrams/persist-id-before-next-step.abandon-check.svg)

## Pitfalls

The step whose response may be lost has to create something that does nothing on its own, such as a draft. If it starts work immediately, you can no longer count on what's left on the server being idle.

The server also has to offer a way to list what sits under an id, or the unclear case can't be resolved.

The save has to finish before the next request leaves. A save that is delayed to batch up changes won't do, because the request can go out before the id is stored.

A conflict over a lock or a [[Lease]], which is a time-limited lock on a shared resource, is retried with the same identity, never with a new one.

## References

- Where the ids can be stored: `sessionStorage`, or a transaction
- In the source case the chain is create → prepare → authorize → submit, with `workId` saved before prepare and `executionId` before authorize and submit; giving up lists the executions first and takes back a live one

## Related

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[Idempotency key]]
- [[Lease]]
