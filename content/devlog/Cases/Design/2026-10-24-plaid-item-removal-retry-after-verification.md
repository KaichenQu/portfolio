---
type: case-design
date: 2026-10-24
tags: [design, backend, go, retry, third-party-api]
aliases: [Plaid keeps billing after verification, orphan queue for failed deletes, permanent 4xx retried forever, disconnect always returns 502, access token lost on restart]
status: solved
publish: true
---
# Plaid Item removal: retry after verification

KairoTrade uses Plaid, a service that links an app to a user's bank or brokerage account, to verify a user's account. After that it needs nothing from the link, so the link should be removed. Until 10/24 it never was, and Plaid bills every link monthly for as long as it exists. Removing one takes the access token the app was given for it, and the app kept that token only in memory, so once the token was gone the link could never be removed.

In the final design the server keeps the token until removal succeeds. A failed removal goes into a queue and is tried up to 3 times in all, and a permanent 4xx error ends the tries at once. It took three rounds of review to get there, because each round found a flaw in the previous fix. The last flaw is still open: the queue itself lives in memory, so a restart loses it.

![A successful removal drops the token, a temporary failure keeps it in a retry queue in memory, and a restart loses that queue.](../../Diagrams/2026-10-24-plaid-item-removal-retry-after-verification.removal-states.svg)

## Problem

The second audit of the whole repository found it. The token was held only in memory and was lost when its entry expired after 24 hours or when the process restarted, and nothing ever called Plaid's removal endpoint.

Nothing except removal reads the token. But once it was lost, the link it belonged to could never be removed and went on billing every month. That gave the design its one constraint, that the token has to outlive every failed removal.

## Options

The audit offered two ways to fix it:

- A. Remove the link right after verification and keep only the status.
- B. Remove the links one by one, during cleanup and at shutdown.

The fix took A and added a limited number of retries, and the reviews then changed what that retry meant.

## Review rounds

| Round | Flaw found | Change |
| --- | --- | --- |
| Audit | the token is only in memory and removal is never called, so the link bills forever | remove right after verification |
| First review | if that removal fails the token is dropped, so the link still bills forever | keep the token on the server and retry |
| Second review | a permanent error is retried forever, and the user's disconnect fails with 502 every time | a queue with up to 3 tries, which gives up on a permanent error; disconnect no longer waits for Plaid |
| Release | the queue is in memory and a restart loses it, a window of about 3 minutes | not done |

Each fix solved the problem before it and brought in a new one. Removing at once made the token live only as long as a single call, so one failed call leaked the link exactly as before. Keeping the token and retrying stopped that leak, but it treated every failure the same way, including a 4xx error that will never succeed. The user's disconnect waited for that endless retry, so it failed too. The queue with a limit ended the endless retry.

## Result

After a failed removal the queue holds the token and tries again, 3 tries in all. On a permanent error it gives up and writes a log line. The queue runs apart from the user's request, so disconnecting returns without waiting for Plaid.

The queue in memory was accepted for this release, and a persistent one wasn't built. A restart inside the window of about 3 minutes loses the queued tokens, and those links keep billing.

The final version passed Go's static checks and its tests with the race detector on, across 10 packages, and was released.

## Lessons

Before calling a cleanup that can fail, store whatever the cleanup needs. Removal needs the token here, and if the token doesn't outlive a failed removal, one failure leaks the link for good. It's the same rule as in [[2026-11-04-structure-assistant-submit-recovery-and-abandon]], where the browser saves every id before it sends the next step.

A retry needs two limits, one that separates temporary errors from permanent ones and one on the number of tries. Without the first, a permanent error loops forever.

Something the user does shouldn't wait on a third party's cleanup. Disconnect kept returning 502 until the queue took the cleanup out of its path.

Review a fix as if it were a new design. Every round here found a flaw that the previous round's fix had brought in, so that's how I'll do it next time.

When a known gap ships, write down how big it is. The queue is lost on a restart, and this release recorded the window that leaves open.

## References

- The fix: PR #76; the release: PR #78; the issue: #73
- Where the audit found it: `internal/accounts/connection_security.go:155-159` and `internal/accounts/aggregators.go:88-99`
- Plaid's removal endpoint: `/item/remove` (Plaid calls each link an Item)
- The log line for an abandoned removal: `PLAID_REMOVE_ABANDONED`
- The checks: `go vet ./...` and `go test -race ./...`

## Related

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[PR]]
