---
type: pattern
date: 2026-11-09
tags: [idempotency, recovery, frontend-state, workflow]
aliases: [page refresh mid upload, resume multi step requests, save server id in sessionStorage, orphaned objects after crash]
---
# Persist id before next step

In a multi-step chain that the client drives, I write each server-assigned id to durable local storage before sending the request that depends on it. Durable local storage is client storage that outlives the page's memory, such as `sessionStorage`.

The ids the client holds then bound what the server can hold, so recovery and abandon decisions can be read off local state, and they need a server read only in the one ambiguous case.

## Trigger scenario

The client sends a chain of requests, and each step needs the id that the previous step returned. A crash or reload can land between any two steps. Afterwards the client must decide whether to recover the chain or abandon it, and it can only act on ids it still has.

## Procedure

1. Generate the client-side [[Idempotency key]] and freeze the request payload. An idempotency key is a unique value the client attaches to a request, so the server treats a retry as the same request. Persist both before the first request. If the write fails, send nothing.
2. When step k returns id_k, persist id_k before sending step k+1.
3. Retries reuse the persisted keys and ids. They never mint new ones.

![Persisting id_k before the next request leaves enough identity to find the server-side child after a crash or reload.](../Diagrams/persist-id-before-next-step.crash-window.svg)

## Underlying mechanism

Each write happens before the request that could create something new. So local state always tells you the most the server can hold.

| Local state | Most the server can hold |
| --- | --- |
| nothing persisted | nothing |
| key only | the object created by step 1 |
| id_k, no id_k+1 | the object step k+1 creates, which is inert until step k+2 runs with id_k+1 |
| final id | the finished object; recover by that id |

"Inert" means the object does nothing on its own. It only matters once a later step uses its id.

### Ambiguous case

A lost response for step k+1 leaves the client unsure: the server may hold an object the client never saw.

Before giving up on it, I list the children of id_k, the objects the server holds under it, and I don't assume none exists. If one is live, I re-bind it, which means taking it back as the object the chain continues with.

![When an execution response is lost, reading the saved Work’s children reveals whether to rebind a prepared execution or abandon recovery.](../Diagrams/persist-id-before-next-step.abandon-check.svg)

## Caveats and counterexamples

The step whose response may be lost must create something that does nothing on its own, such as a draft or a `prepared` record, because if it starts work immediately, the bound no longer means "inert". The parent must also expose a way to list its children, or the ambiguous case can't be resolved.

Storage writes must be synchronous with respect to the next request (`sessionStorage`, a transaction). A debounced save won't do, because it runs later and the next request can leave before the id is stored. Lease or lock conflicts ([[Lease]]) are retried with the same identity, never with a new one. A lease is a time-limited lock on a shared resource.

## Source cases

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]]: the chain is create → prepare → authorize → submit, with `workId` persisted before prepare and `executionId` before authorize/submit. "Abandon" lists the Work's executions first and re-binds a live one.

## Related

- [[Idempotency key]]
- [[Lease]]
