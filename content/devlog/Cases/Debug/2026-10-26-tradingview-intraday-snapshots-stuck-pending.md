---
type: case-debug
date: 2026-10-26
tags: [debug, backend, infra, auth, python, tradingview]
aliases: [intraday chart stops updating, TV token expired, token never refreshed, 5m and 1h bars missing]
status: open
publish: true
---
# TradingView intraday snapshots stuck in SNAPSHOT_PENDING

On KairoTrade, every intraday series from TradingView (5m, 1h) went to `SNAPSHOT_PENDING`, while daily bars kept working. `SNAPSHOT_PENDING` is the state a series shows when no snapshot is ready yet.

The reason was that `TV_TOKEN` is a [[JWT]] (a signed token that carries its own expiry time, `exp`) that lives about 4 hours, and nothing renewed it. Once that time passed, the feed couldn't pull intraday data any more. [[PR]] #109 fixed it by having the feed's sidecar fetch a new token from the TradingView login session 10 minutes before expiry. A sidecar is a separate small service next to the main one, and here it's the Python service on the feed VM that talks to TradingView for the API.

The case is still open, though. On 10/29 the sidecar's `/history` calls failed again, and the cause of that second outage isn't established.

How the token is obtained in the first place is covered in [[2026-07-08-tradingview-auth-token-no-longer-a-cookie]], and it's no longer a browser cookie. This note picks up after that, with a token in hand that runs out.

## Observed symptoms

| Date | Seen | Unaffected |
| --- | --- | --- |
| 10/25 | `MNQ1!` (CME_MINI): every period `SNAPSHOT_PENDING` | Yahoo `MNQ=F` normal |
| 10/26 | NVDA, `MNQ1!`, `MES1!`, 5m and 1h: all `SNAPSHOT_PENDING` | daily bars normal |

What was hit on 10/26 was every intraday series on the TradingView path, stocks and futures alike.

## Reproduction

The briefs record no deliberate reproduction. But the pattern follows from the token's lifetime, so about 4 hours after a token was set, every intraday series stops updating at the same moment, and it stays stopped until someone sets a new token.

## Investigation timeline

The source briefs record what each session saw and concluded, but they don't record the commands run in between.

1. On 10/25 only one futures root was affected, with `MNQ1!` pending. Yahoo's `MNQ=F` was fine, so the market data existed and only the TradingView path was failing. The hypothesis written down that evening was an expired TradingView subscription, with this as the next check:

   ```bash
   journalctl -u tvfeed
   ```

   The session did not run it.

2. By the afternoon of 10/26 the scope had widened, and NVDA and `MES1!` were pending too, on both 5m and 1h, while daily bars were normal. A failure across stocks and futures on every intraday interval points at something the whole intraday path shares.

   Reading the feed VM's logs from the agent session didn't work:

   ```
   Permission denied (publickey)
   ```

   The note left for me was to run `journalctl -u tvfeed` from an ordinary terminal instead.

3. That evening the session established the cause. `TV_TOKEN` is a JWT of about 4 hours, and every intraday series goes to `SNAPSHOT_PENDING` once it expires. The brief doesn't record which log line or decoded `exp` claim showed this.

The 10/25 guess had named the subscription, but the cause turned out to be the token's own lifetime.

## Root cause

The sidecar authenticated with one fixed `TV_TOKEN`, a JWT that expires after about 4 hours, and it had no step that replaced it. Daily bars were served without that token (Yahoo's `MNQ=F` was normal on 10/25), so they kept working while every intraday series stopped.

![Refreshing TV_TOKEN ten minutes before its roughly four-hour expiry keeps intraday requests from falling into SNAPSHOT_PENDING.](../../Diagrams/2026-10-26-tradingview-intraday-snapshots-stuck-pending.refresh-timeline.svg)

## Fix

| Item | Value |
| --- | --- |
| PR | #109 (claude2), merged as `162ea9a` |
| Change | the sidecar uses `TV_SESSIONID` + `TV_SESSIONID_SIGN` to fetch the TradingView `/chart/` page and take a new token from it |
| Refresh | in the background, 10 minutes before the current token expires |
| Tests | 129 Python unit tests pass |
| Deploy | `rsync` to the feed VM |

`TV_SESSIONID` and `TV_SESSIONID_SIGN` hold the TradingView login session, and the names match the `sessionid` / `sessionid_sign` cookies the July case found in the browser. So the token is now derived from the session and nobody sets it by hand.

The `pip` step of the deploy was skipped, because the feed VM runs Python 3.10 and `requirements.txt` pins `pandas==3.0.6`, which needs 3.11. That has to be fixed before the next dependency is added.

Checks after the deploy:

```
/token          source: sessionid, valid, expires 2026-10-27T06:48Z
MES1! 5m        asOf 2026-10-27T02:20Z
NVDA 5m         asOf 2026-10-26T19:55Z
```

The sidecar's `/token` endpoint reports where the current token came from and when it expires, so the check needs no shell on the VM.

## Second outage on 10/29

Three days later the new K-line store stayed empty, and the trail led back to the sidecar. A K-line is one OHLC bar (open, high, low, close), and the K-line store keeps those bars in Redis.

| Time (UTC) | Observed |
| --- | --- |
| 01:06:53 | last successful sidecar call from the old quote path |
| 10:55 | deploy of `524bbd7` |
| 11:00-11:28 | `MES1!` 5m still the 300-bar snapshot from 01:06; `ohlcv-series` `updatedAt` empty |
| 12:00:55 | NVDA 1d falls back to Yahoo, so the sidecar's `/history` call failed |
| 12:40 | deploy of `a8c0808` (#153); `ohlcv-series` still empty |

What the brief established is that the sidecar's `/history` returns failures to the API, though the data can't show whether they started before the 10:55 deploy. A possible trigger is that the deploy's cold start sends about 32 requests of 600-1000 bars each.

#153 doesn't fix the sidecar. What it does is shorten the gap after the sidecar recovers:

| Change in #153 | Value |
| --- | --- |
| silent returns in the K-line store | now logged with a `reason` |
| empty result | no longer negatively cached for 1 hour |
| failed fetch | retried within 5 minutes |
| sidecar request timeout | 12 s → 20 s |

A negative cache stores the answer "no data" so the next caller doesn't ask again. But with a one-hour negative cache, an empty answer could outlive a sidecar recovery by up to an hour.

One check is still open, which is to search the feed VM's log since 01:00 for token and history errors:

```bash
ssh <feed-vm> "sudo journalctl -u tvfeed --since '2026-10-29 01:00' | grep -E 'No data returned|ERROR|Traceback|token|n_bars' | tail -80"
```

The brief also asks whether the TradingView session id itself had expired, since #109 derives every new token from that session id and an expired session would stop the refresh as well. Nobody has answered that yet. The other eight futures roots (ES, NQ, RTY, M2K, YM, MYM, CL, GC) are also waiting for the sidecar to recover before they get verified.

## Lessons and small tricks

Next time every series on one path fails together while another path serves the same symbols, I'll look at what the failing path shares, such as a credential, before looking at symbols or exchanges.

A token with an `exp` needs something that renews it before `exp`. The way to do it is to keep the longer-lived credential (here the login session) and derive the short-lived token from it on a schedule, with a margin before expiry. It's also worth putting credential state on an endpoint, since `/token` (source, validity, expiry) turned the post-deploy check into a plain request.

Here the K-line store returned empty without a log line and cached the empty answer for an hour, and a fallback that hides a failure like that makes it last longer. Every silent return should log a reason, and a result that may only mean "upstream is down right now" shouldn't be negatively cached.

## Related

- [[2026-07-08-tradingview-auth-token-no-longer-a-cookie]]
- [[2026-10-24-yahoo-request-budget-and-daily-bar-store]]
- [[log-placement]]
- [[JWT]] · [[TTL]] · [[SSH]] · [[PR]]
