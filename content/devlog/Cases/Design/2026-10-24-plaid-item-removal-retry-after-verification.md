---
type: case-design
date: 2026-10-24
tags: [design, backend, go, retry, third-party-api]
aliases: [Plaid keeps billing after verification, orphan queue for failed deletes, permanent 4xx retried forever, disconnect always returns 502, access token lost on restart]
status: solved
publish: true
---
# Plaid Item removal: retry after verification

KairoTrade uses a Plaid connection (Plaid links an app to a user's bank or brokerage account) to verify a user's account, and needs nothing from it afterwards, so the connection should then be removed. Until 10/24 it never was. Plaid records each such link as an Item and bills it monthly while it exists, so every verified connection kept billing. Removing an Item means calling `/item/remove` with its access token, the credential the app holds for that one Item, and the app only held that token in memory, so once it was gone the Item couldn't be removed.

The final design keeps the token on the server until removal succeeds. A failed removal goes to an orphan queue, with up to 3 tries in all, and a permanent 4xx abandons it at once. It took three review rounds to get there, because each one found a flaw in the previous fix, and the last flaw found is still open: the queue lives in memory.

## Background and constraints

The second full-repo audit (main `2d4a7b3`) listed it as should-level item 7:

```
internal/accounts/connection_security.go:155-159
internal/accounts/aggregators.go:88-99
```

The audit found that the Plaid access token was held only in memory, that it was lost when its entry expired after 24 hours or the process restarted, and that `/item/remove` was never called.

Nothing other than removal ever read the token. But losing it meant the Item could never be removed, and it went on billing every month. The constraint here is that removal needs the token, so the token has to outlive every failed removal.

## Candidate options

The audit offered two fixes:

- A. In `plaidComplete`, call `plaidRemove` right after verification and keep only the status.
- B. Remove the Items one by one during prune and at shutdown.

PR #76 (`audit2-accounts`, claude2) took A, with a bounded retry. The review rounds then changed what "bounded retry" meant.

## Review rounds

| Round | Reviewer | Flaw found | Change |
| --- | --- | --- | --- |
| audit 2 | 3 opus auditors | token only in memory; `/item/remove` never called; the Item bills forever | remove right after verification |
| PR #76 review | Codex | remove right after verification, and a failure drops the token; the Item bills forever | keep the token server-side and retry |
| PR #76 re-review | opus | a permanent 4xx is retried forever; the user's disconnect returns 502 forever | service-level orphan queue, up to 3 tries; a permanent error abandons it and logs `PLAID_REMOVE_ABANDONED`; disconnect no longer waits for Plaid |
| release | — | the orphan queue is in memory and is lost on restart (window about 3 minutes) | not done |

Each fix solved the problem before it and brought in a new one.

1. Removing immediately dealt with "never removed", but it made the token's life as short as one call, so if that call failed the Item leaked exactly as before.
2. Keeping the token and retrying stopped the leak. It treated every failure the same way, though, including a permanent 4xx that will never succeed, so the retry never ended, and the user's disconnect, which waited for it, failed with 502 every time.
3. An orphan queue with a limit stopped the endless retry. The token now lives as long as the queue does, and the queue lives as long as the process.

PR #76 went through two review rounds by opus and two by Codex, and two fix rounds.

## Decision

After a failed removal, the orphan queue keeps the token on the server and tries again, 3 tries in all. On a permanent 4xx it gives up and logs `PLAID_REMOVE_ABANDONED`. It runs at service level, so the user's disconnect returns without waiting for Plaid.

![After verification, Plaid removal drops the token on success or keeps it in a memory-only retry queue that is lost on restart.](../../Diagrams/2026-10-24-plaid-item-removal-retry-after-verification.removal-states.svg)

The in-memory queue was accepted for this release. A restart inside the retry window loses the queued tokens, and those Items keep billing. The brief puts the window at about 3 minutes.

## Verification

| Check | Result |
| --- | --- |
| `go vet ./...` | clean |
| `go test -race ./...` on the final head of #76 (`a8f509d`) | 10 packages pass |
| release | PR #78 (`integration/audit-2` → main), merge `8051511`; issue #73 closed |

## Out of scope (YAGNI)

A persistent orphan queue wasn't built. The brief lists the in-memory queue under "not done", with the restart window above.

## Lessons and small tricks

Before calling a cleanup that can fail, I need to store whatever the cleanup needs. Here removal needs the token, and if the token doesn't outlive a failed removal, one failure leaks the resource for good. It's the same rule as [[persist-id-before-next-step]], applied to a server-side handle.

A retry needs two limits, a split between transient and permanent errors and a maximum number of tries. Without the first, a permanent 4xx loops forever.

Something the user does shouldn't wait on a third-party cleanup. Disconnect kept returning 502 until the queue took the cleanup out of its path.

Next time I'll review a fix as if it were a new design, since every round here found a flaw that the previous round's fix had introduced.

The queue here is in memory and a restart loses it, so when I ship something like that I should write down the window it leaves open, as this release did.

## Related

- [[persist-id-before-next-step]]
- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[yagni-and-designing-for-present-requirements]]
- [[PR]]
