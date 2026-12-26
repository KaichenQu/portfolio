---
type: case-debug
date: 2026-10-26
tags: [debug, backend, infra, auth, python, tradingview]
aliases: [intraday chart stops updating, TV token expired, token never refreshed, 5m and 1h bars missing]
status: open
publish: true
---
# TradingView intraday snapshots stuck in SNAPSHOT_PENDING

KairoTrade gets its intraday prices (5-minute and 1-hour bars) from TradingView. On 10/26 every one of those series stopped updating and sat in `SNAPSHOT_PENDING`, the state a series shows when no snapshot is ready yet, while daily bars kept working.

The cause was an access token that lives about 4 hours, with nothing to renew it. Once it expired, no intraday data could be pulled. The service that talks to TradingView now fetches a new token from the login session 10 minutes before the old one runs out. The case is still open, though: on 10/29 that service's requests for price history failed again, and the cause of the second outage isn't established.

## Symptom

| Date | Stuck in `SNAPSHOT_PENDING` | Still normal |
| --- | --- | --- |
| 10/25 | One futures symbol, `MNQ1!`, on every period | Yahoo's `MNQ=F` |
| 10/26 | NVDA, `MNQ1!` and `MES1!`, on 5m and 1h | Daily bars |

By 10/26 this was every intraday series on the TradingView path, stocks and futures alike.

No deliberate reproduction is recorded. But the pattern follows from the token's lifetime. About 4 hours after a token is set, every intraday series stops at the same moment, and it stays stopped until someone sets a new one.

## Cause

The first guess was wrong. On the evening of 10/25 only one futures symbol was stuck, and Yahoo's data for it was fine, so the market data existed and only the TradingView path was failing. The guess written down was an expired TradingView subscription. The next step was to read the service's log, and that session didn't do it.

By the next afternoon stocks and futures were failing together on every intraday interval, which points at something the whole intraday path shares. Reading the log from the agent session failed with a permission error, and the note left for me was to read it from an ordinary terminal. That evening the session established that the shared thing was the token. Which log line or decoded expiry time showed this isn't recorded.

The token is a [[JWT]], a signed token that carries its own expiry time. The service was given one fixed token and had no step that replaced it. Daily bars were served without that token, so they kept working while everything intraday stopped.

![The token lasts about four hours, and refreshing it ten minutes early keeps intraday requests working.](../../Diagrams/2026-10-26-tradingview-intraday-snapshots-stuck-pending.refresh-timeline.svg)

## Fix

The service is a small Python program that runs next to the main one and talks to TradingView for it. It now uses the TradingView login session to open a chart page and take a new token from that page. This happens in the background, 10 minutes before the current token expires, so nobody sets the token by hand any more. How the token is obtained in the first place is in [[2026-07-08-tradingview-auth-token-no-longer-a-cookie]].

The service also has an endpoint that reports where the current token came from and when it expires, so checking it after the deploy needed no login on the server:

```
/token          source: sessionid, valid, expires 2026-10-27T06:48Z
MES1! 5m        asOf 2026-10-27T02:20Z
NVDA 5m         asOf 2026-10-26T19:55Z
```

One problem stayed behind. The deploy skipped installing dependencies, because the server runs Python 3.10 and the pinned version of pandas needs 3.11. That has to be fixed before the next dependency is added.

## Second outage

Three days later a new store for price bars, kept in Redis, stayed empty, and the trail led back to the same service.

| Time on 10/29 (UTC) | Observed |
| --- | --- |
| 01:06:53 | Last successful call to the service from the old quote path |
| 10:55 | A deploy |
| 11:00-11:28 | `MES1!` 5m still shows the 300-bar snapshot from 01:06, and the new store has no update time |
| 12:00:55 | NVDA daily falls back to Yahoo, so the history request failed |
| 12:40 | Another deploy, and the new store is still empty |

What's established is that the service answers history requests with failures. The data can't show whether that started before the 10:55 deploy. A possible trigger is that deploy's cold start, which sends about 32 requests of 600-1000 bars each.

The 12:40 deploy doesn't fix the service. It shortens the gap after the service recovers:

| What changed | New behaviour |
| --- | --- |
| Silent returns in the new store | Logged with a reason |
| Empty answers | No longer cached for 1 hour |
| Failed fetches | Retried within 5 minutes |
| Request timeout | 20 s, up from 12 s |

Caching empty answers mattered because one could outlive a recovery by up to an hour.

Two checks are still open. The server's log since 01:00 has to be searched for token and history errors. And nobody has answered whether the TradingView login session had itself expired, which would stop the refresh as well, since every new token comes from it. The other eight futures symbols are waiting for the service to recover before they get verified.

## Lessons

When every series on one path fails together and another path still serves the same symbols, look first at what the failing path shares, such as a credential. This time the first guess was the subscription, and the cause was the token's own lifetime.

A token that expires needs something that renews it in time. The way to do it is to keep the longer-lived credential, here the login session, and take the short-lived token from it on a schedule with a margin. It's also worth having the service report the state of its credential, since that turned the check after the deploy into a plain request.

A fallback that hides a failure makes it last longer. Here the new store returned nothing without a log line and cached the empty answer for an hour. Every silent return should log a reason, and an answer that may only mean "the source is down right now" shouldn't be cached.

## References

- Token refresh: PR #109, merged as `162ea9a`; settings `TV_TOKEN`, `TV_SESSIONID` and `TV_SESSIONID_SIGN`
- Changes to the bar store: PR #153, deployed as `a8c0808`
- The service's endpoints: `/token` for the token's state, `/history` for bars
- The service's log: `journalctl -u tvfeed`
- Python conflict: `pandas==3.0.6` in `requirements.txt`
- Futures still to verify: ES, NQ, RTY, M2K, YM, MYM, CL, GC

## Related

- [[2026-07-08-tradingview-auth-token-no-longer-a-cookie]]
- [[2026-10-24-yahoo-request-budget-and-daily-bar-store]]
- [[log-placement]]
- [[JWT]] · [[TTL]] · [[SSH]] · [[PR]]
