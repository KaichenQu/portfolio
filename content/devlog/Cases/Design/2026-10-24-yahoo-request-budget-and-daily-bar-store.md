---
type: case-design
date: 2026-10-24
tags: [design, backend, frontend, cache, redis, rate-limit]
aliases: [Yahoo 429 rate limit, reduce third party API calls, batch sparkline requests, cache daily prices in Redis, shared cache key for public data]
status: wip
publish: true
---
# Yahoo request budget and the daily-bar store

KairoTrade's server gets two things from Yahoo: sparklines, the small price line next to a symbol in a list, and daily price bars. Yahoo answers too many requests with HTTP 429 (Too Many Requests). When the first draft of the sparkline change was multiplied out, it came to about 21,600 calls a day for intraday sparklines alone. Over four sessions, from 10/24 to 10/30, those calls got a ceiling.

Scheduled jobs now make the calls to Yahoo, and pages read only what the server already holds, so the traffic doesn't grow with the number of people looking. Sparkline requests go out in batches, which brought them down to about 1,250 a weekday. Daily bars live in a Redis store that was filled once and is topped up each weekday, and public data is stored once and shared by every user. The live cache hit rate was not measured.

![Pages share one batched request for sparklines, and a separate job adds each day's prices to a long-lived Redis store.](../../Diagrams/2026-10-24-yahoo-request-budget-and-daily-bar-store.request-flow.svg)

## Method

1. Sparklines are fetched in batches on a schedule. A slot runs every 2.5 minutes from 04:00 to 20:00 ET and every 15 minutes outside that window. Each slot asks for 20 symbols per request and makes at most 3 requests, and a 429 stops the slot. In the browser, the watchlist, the ticker tape and the table share one request every 150 s, where each used to fetch on its own.
2. Daily bars come from a store in Redis. It holds 180 symbols with about 370 days each. The first fill left 2 s between requests and paused for 15 minutes on a 429. After that, a job at 20:30 ET on weekdays fetches the last 5 days and merges them by date.
3. Public data is stored under one shared key, so every user's request for the same data reads the same entry. The key carries a version, so a format change starts fresh entries and old ones aren't misread. A private key carries a hash of the user instead. On a miss, a public path still doesn't call the upstream.

```
public:<kind>:v<n>:<id>
```

On 10/29 a similar store was added for candlestick bars of futures and daily prices. It fills from TradingView, and a daily series falls back to Yahoo when that fails. On the day it shipped the TradingView call was failing and the store stayed empty, which is told in [[2026-10-26-tradingview-intraday-snapshots-stuck-pending]]. A follow-up made every silent return log a reason, stopped remembering an empty result as "no data" for 1 hour, and retried a failed fetch within 5 minutes.

## Result

The sparkline ceiling is arithmetic on the schedule. This calculation is derived from it and isn't quoted from a brief:

```
before:  52 symbols × 1 request  × 416 slots ≈ 21,600 requests/day
after:   ⌈52 / 20⌉ = 3 batches   × 416 slots ≈  1,250 requests/day
```

The daily-bar store makes more requests than the old scheme did, about 60 a day before and 180 per weekday now. But it covers 180 symbols, and each request fetches 5 days where the old one fetched 2 years. The whole store takes 2-3 MB. Ten minutes after the deploy, the two symbols checked had 250 bars each.

One fault turned up on the way. The one-day sparkline snapshot had been empty for 13 hours, because Yahoo's sparkline endpoint returns 400 for one of the request parameters, `includePrePost`. Removing it was the fix.

## Options

The briefs record the state before and after each change, with no list of options written down in advance. These are the pairs and what decided each one:

| Question | Before | After | What decided it |
| --- | --- | --- | --- |
| How the server asks for sparklines | One request per symbol per slot (first draft) | Batches of 20, at most 3 per slot | ≈ 21,600 vs ≈ 1,250 requests a day |
| How the browser gets them | Each component fetches | One shared request every 150 s | One request serves all three components |
| Where daily history comes from | 2 years refetched every 12 hours per symbol | A Redis store, filled once and topped up each weekday | 180 symbols covered, 5 days per update |
| Which third-party data to take | - | Only sources whose terms allow it | The terms in the next table |
| How shared data is cached | - | One key format, checked by a static test | One entry per public item, no private data in shared keys |

The terms of every third-party source in use or under consideration were checked as well:

| Source | Terms | Outcome |
| --- | --- | --- |
| StockTwits | No automated scraping without written permission or an approved API | No data taken; only its way of drawing and its refresh rate were copied |
| Quiver | No robot access; personal, non-commercial use only | The existing scraping conflicts with this; left to me to decide |
| Rallies | No crawling | Removed on 10/29, together with its model ranking |
| ai4trade | No terms at all | No licence, not enabled |

## Review

The shared cache changed in several places after cross-review by two agents. A refreshed daily snapshot may now correct history. Only a 404 is remembered as "no data". An out-of-date intraday snapshot is marked as such, and a 12-row watchlist that hits a 429 makes 1 call where it would have made 36. The audit found no private data under a public key, and the logs carry neither prompt text nor user ids.

## Leftovers

- Whether to load the long daily snapshot ahead of time is undecided.
- Cache headers on public responses and the polling frequency are not done.
- How Redis on the host persists and evicts data is unconfirmed.
- The full S&P 500 was not added to the daily store, and the 2.5-minute window was not narrowed to 09:30-16:00 ET.

## Lessons

Write a request budget out as arithmetic, with symbols, batch size and slots per day. The 21,600 was plain to see as soon as the first draft was multiplied out.

Let a scheduler own every upstream call and have pages read only what it stored. Then the traffic follows the schedule and doesn't grow with the number of viewers.

Read a data source's terms before writing its scraper. Three of the four sources here forbid automated access.

Remember "no data" only for a narrow set of answers. An empty answer may only mean the upstream is down, so empty results are no longer cached and only a 404 is.

Put a version in every cache key, so a format change writes new entries and old ones don't get misread.

## References

- Sparkline schedule and batches: PR #80, #84, #81, released in #85; fixes in #87, #90, #95
- Daily-bar store: issue #92, PR #94, released in #97
- Candlestick store: PR #139, follow-up #153, key prefix `ohlcv:v1:`
- Public data cache: issue #196, PR #201 to #204, #207, #208
- Shared browser store: `useIntradaySparks`, reading `/api/spark`
- Redis check still to run: `redis-cli CONFIG GET save`

## Related

- [[2026-10-26-tradingview-intraday-snapshots-stuck-pending]]
- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[yagni-and-designing-for-present-requirements]]
- [[TTL]] · [[SPA]] · [[PR]]
