---
type: case-design
date: 2026-12-01
tags: [design, multi-agent, performance, sqlite, frontend, review, git]
aliases: [slow page load fix, multiple Codex sessions in worktrees, adding missing database indexes, file watcher fired on unfinished report, Codex silently ignored ultrafast tier]
status: solved
publish: true
---
# Four parallel Codex workers on site speed, SQLite indexes and rule audits

resume-check is an internal hiring tool, a website over one SQLite database file on a small server. Its pages opened slowly, so I asked for that to be looked at, along with the scoring rules and anything else broken, and partway through I added a check of the storage and the database indexes. I also said to merge and deploy without stopping to ask. Four AI coding sessions worked on it in parallel, each in its own copy of the code, and four independent reviewers read the work before it was merged.

All six views now open faster. The slowest, the pool tab, went from 3,945 to 1,727 ms on a throttled browser. Among the causes, the server was sending the quoted evidence with every candidate, and signed-out visitors were downloading the signed-in app before anything checked their session. The review took back 3 of the first round's 75 commits and had 2 reworked, and one of those it took back was a scoring rule changed under the name of a bug fix. Part of the wait can't be fixed in code, because on the live site 368 of the 555 ms before the first byte is connection setup.

![Four parallel sessions produced 75 commits, four independent reviewers read them, and everything was joined in one line of 95 commits on the main branch.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.workflow-split.svg)

## Method

1. The work is split by which files it touches. Scoring rules, server speed with the indexes, client speed, and correctness each got their own branch and their own [[worktree]], a working directory checked out from the same repository. It didn't start that way. One session began alone on everything, and it was narrowed to the scoring rules when I asked for several in parallel.
2. The main sessions hand out the legwork. I interrupted a second time to have reading, measuring, editing and test runs go to subagents, so the main model's fast turns weren't spent on them.
3. Every branch gets its own reviewer. Each was read-only, ran on a different model, and had one question to answer: is this a bug, or a policy change presented as a fix?
4. The branches are joined in a straight line. Commits from three branches were picked one by one onto the fourth, with no merge commits. Two branches carried an identical patch, which was applied once.

Speed was measured on a local copy with 730 resumes and 4 open jobs. The browser was slowed to a quarter of its CPU speed, with 100 ms of latency and 400 kB/s down.

## Result

| View | Before (ms) | After (ms) | Change |
| --- | ---: | ---: | ---: |
| Pool tab | 3,945 | 1,727 | -56% |
| Job page | 2,851 | 1,533 | -46% |
| Resume | 1,951 | 1,201 | -38% |
| Home | 1,898 | 1,248 | -34% |
| Talent pool | 1,683 | 1,335 | -21% |
| Login | 1,589 | 814 | -49% |

![Bars for six pages show the time until the page is usable, before and after, and all six got shorter.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.page-load-before-after.svg)

These were some of the causes, each measured before and after its fix:

| Cause | Before | After |
| --- | --- | --- |
| The candidate list sent the evidence quote of every check | 1,375,595 B, 52.3 ms | 148,722 B, 12.0 ms |
| The pool list did the same | 3,712,690 B, 136.3 ms | 436,886 B, 31.3 ms |
| The review page looked up each duplicate's original one by one | 29 queries, 34.5 ms | 5 queries, 8.3 ms |
| Signed-out visitors downloaded the signed-in app's code | 339,140 B, 17 requests | 154,561 B, 9 requests |
| Page code held back the first data request on the home page | starts at 1,486 ms | starts at 764 ms |
| Every row of a 630-row list set up two tooltips | 957 ms of script on a tab switch | 366 ms |
| Full-text search built a text excerpt for every match, then threw most away | 106.1 ms for 670 matches | 6.3 ms |

![Bars for six server queries show the typical time before and after, and all six got shorter.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.api-latency-before-after.svg)

Five indexes were added, 172,032 B in total on that database, after the query plans of 89 places in the code that run SQL had been checked. No existing index was dropped. Two of the existing ones, on phone and email, showed no hits on the old data, but queries use them as soon as those fields are filled.

What's left on the live site is mostly the network. From my Mac, the first byte of the login page took 555 ms:

```text
login 200 844B ttfb=0.554808s connect=0.184111s tls=0.368013s
```

One round trip is about 185 ms, and connecting and then agreeing on encryption takes two of them before the server even sees the request. Changing the application can't touch that.

![The 555 ms before the first byte split into 184 ms to connect, 184 ms to set up encryption, and 187 ms for the server and the way back.](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.ttfb-breakdown.svg)

In all, 95 commits went to the main branch, and the test suite grew from 329 to 469 passing tests. Before the merge, an attempt to read the production settings and check the new code against them was refused by the permission check. The lead session merged on the review's analysis and ran the rules check on the server right after the deploy, where it passed. Rescoring production by the rules alone changed 8 of 606 scored rows.

## Review

| Area | What the reviewer found | Outcome |
| --- | --- | --- |
| Scoring | Matching the pieces of a school name against short names raised `北京联合大学/北京` from 60 to the 100 of `北京大学` | Reverted and reworked: pieces match only full names or listed aliases |
| Scoring | The highest grade allowed without a quote went from 50 to 40, and an existing test's expected total was rewritten from 65.6 to 62.2 | Reverted, left for me to decide |
| Scoring | A guard against a stored state that nothing in the code can write | Reverted |
| Scoring | A fix to how degrees are ordered dropped the fallback to the end date when the start year is missing | Reworked, with the fallback restored |
| Correctness | A new flag was filled in only when its column was first added, so after a rollback and a redeploy, new rows silently vanish from pool matching | The flag is refreshed every time the database is opened |
| Server speed | Old and new code gave the same 4,880 outputs apart from the database size, but a query that names its index fails if that index exists with an older definition | Approved; an index whose definition differs is now rebuilt |
| Client speed | No recovery button after a page's code failed to load twice, and a row tooltip didn't open on first keyboard focus | Both fixed |

The rewritten test is how the grade limit showed itself. When a bug-fix commit changes what an existing test expects, that's a direct sign of a policy change nobody has approved. The two database problems are written up in [[sqlite-migrations-must-survive-rollback-and-index-drift]].

## Wrong turns

The lead first waited for each session's report by checking that the file wasn't empty:

```bash
until [ -s "$R" ]; do sleep 30; done; sleep 20
```

That fired twice while the session was still writing. One report still had 14 unfilled placeholders, and the other had 29 lines out of an eventual 169. The replacement waits for two things together: a terminal that is idle on two reads 45 s apart, and a closing heading inside the report ([[watch-worker-idle-and-marker-not-file-size]]).

I had also asked whether Codex has an "ultra fast" tier. Its feature list said yes, but its model list offered only the ordinary fast one, called priority. A live launch settled it:

```bash
codex -m gpt-6.2-astra -c model_reasoning_effort=high -c service_tier=ultrafast ...
```

The status line showed one warning and no sign of fast mode, so Codex had quietly dropped the tier it didn't know and run at standard speed. That session was closed and relaunched on the priority tier.

## Scope

Whether the grade limit without a quote should go from 50 to 40 was left to me, because the prompt contains both rules and changing it shifts past totals. Moving the server closer or adding a CDN would cut the roughly 370 ms of connection setup, but that's network layout and stayed outside this pass. Rescoring with the language model wasn't run on production, since no scoring text or prompt had changed.

## Lessons

Don't start a review on the strength of a report file existing. The watcher fired early twice this time, so I'd wait for both an idle terminal and a closing heading.

After passing a new flag or tier to a tool, look at what the running session says it's using. Codex dropped a tier it didn't know with only a one-line warning and ran at standard speed ([[config-on-disk-is-not-config-in-effect]]).

A flag that a migration computes from other data should be refreshed on every open, so a rollback can't leave stale values behind. And if a query names its index, the index's definition has to be checked and repaired before the query runs.

Ask an independent reviewer outright whether a commit is a bug fix or a policy change, and check every diff that edits an existing test's expectation.

When joining parallel branches one commit at a time, compare the patches first. The same patch on two branches gives the same id, so the duplicate can be skipped:

```bash
git show <sha> | git patch-id --stable
```

## References

- The tier setting: `service_tier` (`ultrafast` was dropped, `priority` works); the tiers each model has are in `~/.codex/models_cache.json`
- The indexes and migrations: `src/resume_check/store.py`; the flag is `has_pool_record`, and the query that names its index uses `INDEXED BY`
- The search excerpts: `snippet()` in `src/resume_check/search.py`
- The school name rules: `src/resume_check/schools.py`; the grade limit: `src/resume_check/score.py`

## Related

- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]
- [[parallel-claude-code-sessions-with-git-worktrees]]
- [[config-on-disk-is-not-config-in-effect]]
- [[dump-then-grep-strings-from-binaries]]
- [[watch-worker-idle-and-marker-not-file-size]]
- [[sqlite-migrations-must-survive-rollback-and-index-drift]]
- [[yagni-and-designing-for-present-requirements]]
- [[reproduce-before-fixing-verify-after]]
- [[git]] · [[process-network]] · [[SPA]] · [[Playwright]] · [[worktree]] · [[PR]] · [[SSH]] · [[LLM]]
