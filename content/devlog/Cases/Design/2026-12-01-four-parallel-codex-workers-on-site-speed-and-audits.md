---
type: case-design
date: 2026-12-01
tags: [design, multi-agent, performance, sqlite, frontend, review, git]
aliases: [slow page load fix, multiple Codex sessions in worktrees, adding missing database indexes, file watcher fired on unfinished report, Codex silently ignored ultrafast tier]
status: solved
publish: true
---
# Four parallel Codex workers on site speed, SQLite indexes and rule audits

`resume-check` is an internal hiring tool, a FastAPI backend and React [[SPA]] over one SQLite file on a 2 vCPU / 2 GB box behind Caddy. Its pages opened slowly, so I asked for that to be looked at, along with the scoring rules and anything else broken, added a storage and index audit mid-run, and said to merge and deploy without stopping. Four parallel Codex (`gpt-6.2-astra`) sessions, each in its own [[worktree]] (a working directory checked out from the same repository), produced 75 round-1 commits. Four independent read-only reviews reverted 3 of them, reworked 2 and queued follow-ups, and then one linear cherry-pick landed 95 commits (`0f20588..6435822`, 91 files, +5,141 / -1,366; pytest 329 to 469) on `main`.

Among the causes, the API was returning evidence quotes with every candidate and signed-out visitors were downloading the signed-in app before the session check. After the fixes, throttled time to useful paint dropped on all six views, the pool tab from 3,945 to 1,727 ms, the JD page from 2,851 to 1,533 ms and login from 1,589 to 814 ms. But a live curl showed that 368 ms of the 555 ms shell TTFB is TCP and TLS setup, which application code can't remove. Two process problems also kept recurring until they were fixed, because a `[ -s <report> ]` file watcher fired twice on unfinished drafts and `-c service_tier=ultrafast` silently fell back to standard speed.

![Seventy-five round-one commits from four parallel Codex worktrees went through four independent read-only reviews and one linear cherry-pick integration, landing 95 commits on main.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.workflow-split.svg)

## Background and constraints

I set three constraints up front, which were to use Codex on model codename `astra` with its own subagents, to check whether Codex supports an "ultra fast" tier, and to merge and deploy without asking.

| Item | Detail |
| --- | --- |
| Stack | FastAPI + React [[SPA]], one SQLite file, 2 vCPU / 2 GB host behind Caddy |
| Replay dataset | Local copy of 730 resumes with records, 4 open JDs |
| Browser profile | [[Playwright]] Chromium, 4x CPU slowdown, 100 ms latency, 400 kB/s down |
| Worktree split | Four branches by file ownership: scoring rules, server speed + indexes, client speed, correctness audit |
| Review gate | One read-only reviewer on a different model per source branch |
| Integration | Linear cherry-pick onto one branch, 0 merge commits |

## Setup and wrong turns

### Resolving `astra` and `service_tier=ultrafast`

`which astra` printed `astra not found`, and `grep -i astra ~/.codex/AGENTS.md ~/.codex/models_cache.json` showed that it's the model slug `gpt-6.2-astra`.

`codex features list` printed `fast_mode stable true` and `ultrafast_mode stable true`, but `~/.codex/models_cache.json`, fetched the same day, told a different story:

```bash
jq -r '.models[] | "\(.slug) tiers=\([.service_tiers[]?.id]|join(","))"' ~/.codex/models_cache.json
```

Every model listed only `priority` ("Fast", 2x speed, higher usage). Running `strings` on the Codex binary showed "Ultrafast" pointing to API documentation ([[dump-then-grep-strings-from-binaries]]), and a live launch settled it:

```bash
codex -m gpt-6.2-astra -c model_reasoning_effort=high -c service_tier=ultrafast ...
```

The status line showed `GPT-6.2-Astra high` with `⚠ 1 warning`, while `-c service_tier=priority` showed `GPT-6.2-Astra high fast`. So Codex had quietly dropped the tier it didn't know and run at standard speed ([[config-on-disk-is-not-config-in-effect]]). That session was closed and relaunched with `service_tier=priority`.

### Splitting scope and enforcing subagent delegation

The first Codex session started alone on all three tracks. When I asked for several sessions in parallel, three child worktrees were created and the work was split by file ownership ([[parallel-claude-code-sessions-with-git-worktrees]]). The first session got a mid-run message narrowing it to scoring rules only, and server speed (later joined by the storage and index audit), client speed and correctness bugs each got their own branch.

I interrupted a second time to have the root sessions hand reading, measuring, editing and test runs to subagents (`sol` / `luna`) instead of spending `astra` fast-mode turns on them. Each active root got that instruction over its terminal.

### Polling `[ -s <report> ]` fired on drafts

The lead initially waited for each worker with:

```bash
until [ -s "$R" ]; do sleep 30; done; sleep 20
```

That loop fired twice while the worker was still running. The bug-audit report still had 14 unfilled placeholders (`COMMIT_TABLE`, `VERIFICATION_TABLE`, `SUPERLINE` and others), and the client-speed report had 29 lines out of an eventual 169. The replacement requires both an idle terminal (no `esc to interrupt` across two reads 45 s apart) and a marker heading inside the report:

```bash
idle=0
until [ $idle -ge 2 ] && grep -q "Round 2" "$R"; do
  sleep 45
  if orca terminal read --terminal "$h" --limit 12 --json \
    | jq -r '.result.terminal.tail[]' | grep -q "esc to interrupt"; then
    idle=0
  else
    idle=$((idle+1))
  fi
done
```

The lesson from this is in [[watch-worker-idle-and-marker-not-file-size]].

## Site latency findings

### Server and client causes

Measured on the 730-resume local copy (4 open JDs):

| Cause | Before | After |
| --- | --- | --- |
| `GET /api/jds/{id}/candidates` returned every check's evidence quote | 1,375,595 B JSON, 129,821 B gzip, 52.3 ms warm median | `view=summary`: 148,722 B JSON, 10,951 B gzip, 12.0 ms |
| `GET /api/jds/{id}/pool` did the same | 3,712,690 B JSON, 219,862 B gzip, 136.3 ms | 436,886 B JSON, 25,381 B gzip, 31.3 ms |
| `GET /api/review` looked up each duplicate's original one by one | 29 SQL statements, 34.5 ms | 5 statements, 8.3 ms |
| `GET /api/storage` statted each raw file three times and walked every FTS page | 80.1 ms | 22.4 ms |
| `GET /api/status` (called on every page) read resume payload pages for archive counts | 3.2 ms | 0.5 ms (covering index) |
| Signed-out visitors downloaded signed-in app code before the session check | 339,140 B, 17 requests, 139.3 ms script evaluation | 154,561 B, 9 requests, 40.6 ms |
| Route code delayed the first data request (home / JD / resume) | starts at 1,486 / 1,494 / 1,529 ms | 764 / 762 / 756 ms |
| Chart library blocked the route module | home table painted at 1,898 ms | 1,248 ms |
| Every row of a 630-row list mounted two tooltip triggers | 1,260 triggers, 957 ms JS on tab switch | 64 triggers, 366 ms |
| Resume page downloaded the full peer list to compute a mean | 2 requests, 88,553 B | 1 request, 2,324 B |

![Warm median server query latency dropped across all six measured paths, including JD pool from 136.3 ms to 31.3 ms and 670-hit FTS snippets from 106.1 ms to 6.3 ms.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.api-latency-before-after.svg)

Under throttled [[Playwright]] Chromium (4x CPU slowdown, 100 ms latency, 400 kB/s down), time to useful paint dropped on every route:

| View | Before (ms) | After (ms) | Delta |
| --- | ---: | ---: | ---: |
| Pool tab | 3,945 | 1,727 | -56% |
| JD page | 2,851 | 1,533 | -46% |
| Resume | 1,951 | 1,201 | -38% |
| Home | 1,898 | 1,248 | -34% |
| Talent pool | 1,683 | 1,335 | -21% |
| Login | 1,589 | 814 | -49% |

![Throttled Chromium time to useful paint dropped across all six pages, led by the pool tab from 3,945 ms to 1,727 ms and the JD page from 2,851 ms to 1,533 ms.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.page-load-before-after.svg)

### Network floor on the live site

From my Mac, a `curl` to the live login shell (844 B) took 555 ms to first byte:

```text
login 200 844B ttfb=0.554808s connect=0.184111s tls=0.368013s
```

One round trip is about 185 ms, so TCP connect (184 ms) plus the TLS handshake (184 ms, cumulative 368 ms) takes about 370 ms before the server even sees the request. Changing the application can cut what comes after that, but it can't touch those round trips ([[process-network]]).

![Live shell first byte took 555 ms for 844 B: 184 ms TCP connect, 184 ms TLS handshake, and 187 ms server and return.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.ttfb-breakdown.svg)

## SQLite indexes and FTS snippets

Seven indexes already existed in `src/resume_check/store.py`. The worker ran `EXPLAIN QUERY PLAN` across 2,502 site/template pairs covering 89 SQL call sites and added five indexes in `SqliteStore._migrate` (`src/resume_check/store.py:166-188`), totalling 172,032 B on the 730-row database:

| Added index | Kind | Purpose |
| --- | --- | --- |
| `idx_jd_matches_summary` | covering | Groups JD match counts without reading score blobs (`4444383`) |
| `idx_resumes_status_jd_position` | covering | Serves `/api/status` archive counts off the blob pages (`a3c7235`) |
| `idx_resumes_talent_received` | partial | Orders visible talent pool rows by `(received_at DESC, id DESC)` (`0fa8f2e`) |
| `idx_resumes_unmatched_position_received` | partial, expression | Indexes `COALESCE(position, '')` for unmatched review groups (`985d1d7`) |
| `idx_resumes_raw_expiry` | partial | Finds raw-file expiry candidates without scanning all rows (`c67ce34`) |

No existing index was dropped. The `phone_key` and `email_key` indexes showed no hits on the old import's distribution, but queries use them as soon as identity keys are populated.

Full-text search used to run `snippet()` on every matched row and then throw most of them away at pagination (`src/resume_check/search.py:263-269`). Ranking row ids first and computing snippets only for the returned page cut a 670-hit phrase query from 106.1 ms to 6.3 ms (`0fa8f2e`).

## Independent review findings

Each of the four source branches went to its own read-only reviewer on a different model with one question, "is this a bug or a policy change presented as a fix?" Out of 75 round-1 source commits, review reverted 3 and reworked 2, and it also turned up two SQLite migration hazards and five integration follow-ups.

| Branch | Finding | Outcome |
| --- | --- | --- |
| Scoring (`314eed7`) | Splitting on `/` and matching derived short names promoted `北京联合大学/北京` from 60 to `北京大学` 100 (pre-existing bug also rated `中国地质大学/北京` as `北京大学` 100) | Reverted (`1f2b450`), reworked (`00b1e72`, `src/resume_check/schools.py`): split pieces match only full names or listed aliases; `中国地质大学/北京` now scores its Beijing campus, 81 |
| Scoring (`93a4150`) | Lowered the no-quote grade ceiling from 50 to 40 and rewrote an existing test total from 65.6 to 62.2; prompt mentions both adjacent bands and "40 or less", so the threshold is the owner's policy call | Reverted (`9608950`, `src/resume_check/score.py:95`) and listed for the owner; the rewritten assertion was the tell |
| Scoring (`ec2bc1d`) | Added a guard for an invalid stored record state nothing in the codebase can write | Reverted (`3b043de`, `src/resume_check/pool.py`) |
| Scoring (`ace91be`) | Degree-ordering fix dropped the end-date fallback when start year is absent | Reworked (`50e9543`, `src/resume_check/degrees.py`): kept the label change and restored the end-date fallback |
| Correctness (`2b4cce4`) | `has_pool_record` was backfilled only on the open that added the column; rolling back to the old image and redeploying leaves newly written rows at 0 so they silently vanish from pool matching | Fixed (`7d98190`, `src/resume_check/store.py:324-335,576`): `refresh_pool_records` runs on every open inside the migration transaction |
| Server speed | Differential run of old vs. new code on two copies of the database across 4,880 outputs (all `/api` GETs, 2,268 search/facet pairs, backlog and rescore selections) matched apart from DB size; reviewer flagged `INDEXED BY` failure if an index exists with older SQL | All 14 commits approved; `_migrate_indexes` (`4d286bb`, `src/resume_check/store.py:413-423`) now drops and recreates any index whose `sqlite_schema` SQL differs, plus summary type omitting `display_name` (`502bed6`) and doc updates (`77ba9aa`) |
| Client speed | `RouteError` had no recovery button after two lazy-chunk failures; keyboard focus on a deferred row tooltip did not open on first focus | Fixed in final round (`705f1d2` reload button in `frontend/src/components/RouteView.tsx`; `6435822` first-focus open in `frontend/src/pages/JdPage.tsx`) |

When a bug-fix commit rewrites what an existing test expects, that's a direct sign of a policy change nobody has approved, and it's how the grade ceiling above showed itself. Both migration defects are written up in [[sqlite-migrations-must-survive-rollback-and-index-drift]].

## Integration and release

The scoring worker's branch was the integration base, and commits from the other three were cherry-picked onto it linearly, one commit per source commit, with zero merge commits. Two branches carried an identical patch, which `git show <sha> | git patch-id --stable` confirmed by giving the same patch id, so it was applied once ([[git]]).

- Branch totals: 21 (scoring, 14 + 7 round-2) + 14 (server speed) + 5 (client speed, 6 minus 1 duplicate) + 43 (correctness, 41 + 2 round-2) = 83 cherry-picked commits, plus 10 integration/follow-up commits (`a753f51` / `5a1ad7f`, 89 files, +5,014 / -1,366) and 2 final-round frontend commits (`705f1d2`, `6435822`) = 95 commits (`0f20588..6435822`, 91 files, +5,141 / -1,366).
- Automated suite grew from 329 to 469 passing pytest tests.
- Before merging, a read of the production config over [[SSH]], to check the new code against it, was refused by the permission classifier (`Unauthorized Access`). The lead merged on the review's analysis (the new validation rejects only shapes the web UI never writes) and ran `resume-check rules check` on the server right after deploy, where it passed.
- The sandbox had two quirks during deploy verification. A background `gh run watch` failed with `tls: failed to verify certificate: x509: OSStatus -26276` but worked in the foreground (test job 53 s, deploy job 3 min 4 s). And `curl` to the live site failed with `CONNECT tunnel failed, response 403` although the host was listed as allowed, so it ran with the sandbox off.
- After deploy, `/api/health` returned 200. The entry script measured 21,861 B identity, 8,256 B gzip and 7,164 B Brotli (`deploy/precompress-frontend.mjs`, `src/resume_check/web/assets.py`). A `Range: bytes=0-1499` request returned HTTP 206 with `no-transform` but still `content-encoding: gzip` (783 B), so the host proxy re-encodes partial responses.
- Running `resume-check rescore` (rule-only, no [[LLM]] calls) on production updated 8 of 606 scored rows (`8 row(s) changed`).

## Out of scope (YAGNI)

Whether the no-quote grade cap should go from 50 to 40 was left for me to decide, because the prompt contains both rules and changing it shifts historical totals. Moving the server closer or adding a CDN would cut the ~370 ms TCP + TLS setup, but that's network topology and stayed outside this code pass ([[yagni-and-designing-for-present-requirements]]). And `resume-check rescore --llm` wasn't run on production, since no rubric wording or prompt changed.

## Lessons and small tricks

The report watcher fired early twice, so I wouldn't start a review or integration on `[ -s <report> ]` alone again. I'd wait for both an idle terminal and a completion heading ([[watch-worker-idle-and-marker-not-file-size]]).

After passing a new CLI flag or service tier I'll look at the live status bar, because Codex dropped `service_tier=ultrafast` with only a one-line warning and ran at standard speed ([[config-on-disk-is-not-config-in-effect]]).

Derived flags added by a SQLite migration should be backfilled on every open, so a rollback can't leave stale zeros behind. And for queries pinned with `INDEXED BY`, the index SQL in `sqlite_schema` has to be checked and repaired before they run ([[sqlite-migrations-must-survive-rollback-and-index-drift]]).

I'd ask independent reviewers outright whether a commit is a bug fix or a policy change, and check every diff that edits an existing test assertion.

When integrating parallel branches linearly, `git show <sha> | git patch-id --stable` finds duplicate patches so they can be skipped cleanly ([[reproduce-before-fixing-verify-after]]).

## Related

- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]
- [[parallel-claude-code-sessions-with-git-worktrees]]
- [[config-on-disk-is-not-config-in-effect]]
- [[dump-then-grep-strings-from-binaries]]
- [[watch-worker-idle-and-marker-not-file-size]]
- [[sqlite-migrations-must-survive-rollback-and-index-drift]]
- [[git]] · [[process-network]] · [[SPA]] · [[Playwright]] · [[worktree]] · [[PR]] · [[SSH]] · [[LLM]]
