---
type: case-design
date: 2026-11-04
tags: [design, frontend, backend, idempotency, recovery, frontend-state, workflow, openapi]
aliases: [lost response retry without duplicates, save server id before next step, idempotent multi step submit, check server before giving up, frontend crash recovery for submissions]
status: wip
publish: true
---
# Structure assistant submit recovery and abandon

The structure assistant proposes CAD edits as cards, and each card the user confirms is submitted through a chain of six steps. If a response gets lost on the way, the browser doesn't know what the server actually created. It has to carry on from there without creating the same request twice.

The browser now saves every id the server returns before it sends the next step, so the ids it holds show the most the server can have. Three decisions follow from that. The card's content is frozen before the first request, giving up on a card asks the server first, and structure edit jobs stop taking the single execution slot each task has. The first two are merged. The third was a separate change, still in progress when I wrote this. The technique has its own note, [[persist-id-before-next-step]].

## Method

The chain first creates a work item on the server, then prepares an execution, then authorizes and submits it. The browser keeps its ids in storage that belongs to the tab. The ids it generates itself act as [[Idempotency key]]s, so a retry with the same key gets the same server object back instead of a new one.

![The panel saves each id it gets back before it sends the request that depends on it.](../../Diagrams/2026-11-04-structure-assistant-submit-recovery-and-abandon.submit-chain.svg)

| Moment | Saved in the browser | What the server can have |
| --- | --- | --- |
| Before create | Its own key and the frozen card | At most a draft work item |
| After create, before prepare | The work item's id | At most a prepared execution |
| After prepare, before submit | The execution's id | Anything, recovered by that id |

A prepared execution whose id never reached the browser does no harm. It can't run, because authorizing and submitting both need the id, and it doesn't count as occupying the task.

The card's title and draft are frozen before the first request, and if saving them fails, nothing is sent. So a card the user edits later can never be submitted under an identity that described a different draft.

Another card's background recovery can hold the task for a moment and make a request fail with a conflict. Those are retried up to three times with the same identity. That count comes from a session summary, and it wasn't re-read from the final code.

## Options

| Decision | Passed over | Picked |
| --- | --- | --- |
| Giving up on a card | Mark it abandoned in the browser only | Ask the server first, and reattach to an execution that is still alive |
| The execution slot | Keep one unfinished execution per task | Exempt structure jobs from the slot |

The first version of giving up was the local one, and it broke down in review. If the prepare response was lost, the reviewer asked, what does "abandoned, never run" rest on, when the server may hold an execution the browser never saw? How would anyone reconcile it later, and what stops the next batch of cards from creating the same request again?

![Giving up on a card first checks the server for its executions, and reattaches to one that can be recovered before the card can be marked as never run.](../../Diagrams/2026-11-04-structure-assistant-submit-recovery-and-abandon.abandon-decision.svg)

Now, if the card already has a work item, the browser reads its executions first. Without one the server has no execution, and no request is sent at all. If an execution is still alive it reattaches to it, and the card stays recoverable. Only when there is none is the card marked abandoned. It keeps its key either way, so the next batch reuses that identity and no second work item is created. The price is that an execution whose run has already finished is reattached too, and shows as accepted. I took that because the label is accurate, the rule stays simple, and nothing in the browser can contradict the server.

The slot showed its cost on 11/03. Three cards were confirmed together, the server took the first, and the second got:

```
409 TASK_EXECUTION_BUSY "当前聊天仍有执行或待答问题，暂不能提交新执行或修改输入。"
```

The message says the chat still has an execution or an open question, so nothing new can be submitted.

![The first card took the only slot, so the second was refused and the batch stopped until someone recovered it by hand.](../../Diagrams/2026-11-04-structure-assistant-submit-recovery-and-abandon.execution-slot.svg)

Each later card went through only after the previous run had finished and the user recovered it by hand. Nothing was lost or duplicated, but the runs had become serial, while the panel itself promised up to 10 at once. The limit came in with an earlier change. On 2026-11-04 I decided to exempt structure jobs, in a change of their own.

## Result

Three rounds of browser tests on a local setup showed two things:

- When the create and submit responses were lost, the chain recovered with the same ids, and the server had exactly one work item and one execution per card.
- Replacing 10 of 20 cards kept the count at 20, and the 10 that stayed were byte-identical to the first round.

Giving up and reattaching is covered by unit tests only, not in a browser.

## A misread CI failure

The first CI run failed on a change that had nothing to do with the feature. A step regenerates the API description and compares it with the committed one, and two values had swapped places:

```
               enum:
-                - mock
                 - real
+                - mock
```

One model lists the two values in the opposite order from every other model. The generator merges lists that share a name, and the merged order differs between the Mac and CI.

The agent that regenerated the file had noticed the swapped line. It took the committed file for stale and kept the swap, reasoning that reverting it would fail CI. The fix was to put back the order the main branch had, and a follow-up change lines up the odd model. The lesson is in [[regenerated-contract-nondeterministic-enum-order]].

## Lessons

Save a server id before sending the step that needs it. The saved ids then bound what the server can have, so recovering and giving up both know what may exist.

Ask the server before giving up, and reattach to whatever is still alive. That keeps it to one rule, and the browser can't end up contradicting the server.

When a regenerated file flips something unrelated, suspect the generator. This time the flip was read as a stale file, when it was a sign that the output isn't deterministic.

## References

- The merged change: PR ▒▒▒▒, for issue ▒▒▒▒
- Where the serial limit came in: PR ▒▒▒▒ (batch confirm), against the ten-way concurrency of PR ▒▒▒▒
- The slot exemption: branch `fix/structure-execution-occupancy`
- The order fix: branch `fix/structure-source-enum-order`
- Giving up: `abandonPromptSuggestion`, and the slot count in `task_execution_occupancy`
- The retried conflict: `409 TASK_ACTIVITY_CONFLICT`

## Related

- [[persist-id-before-next-step]]
- [[regenerated-contract-nondeterministic-enum-order]]
- [[2026-10-15-structure-run-parallelism-capacity]]
- [[Idempotency key]] · [[Lease]]
- [[Playwright]] · [[e2e|E2E]] · [[PR]] · [[CI-CD]]
