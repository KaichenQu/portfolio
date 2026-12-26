---
type: moc
tags: [moc, debug, design, method]
---
# Debugging and design method

47 notes. The reusable procedure notes that no single incident owns; the case-specific maps
link to the cases, this one links to the method.

![Debugging narrows the suspect range, verification compares the same evidence, and design puts rules at the boundaries that own them.](../Diagrams/debugging-and-design-method.mechanism-groups.svg)

## Narrowing the search space

- [[binary-search-fault-localization]] — halve the suspect set until one change remains
- [[locating-regressions-with-git-bisect]] — the same idea over commit history
- [[comment-bisection-to-locate-a-crash]] — the same idea inside one file
- [[bisect]]

## Before and after the fix

- [[systematic-troubleshooting]] — symptom, hypothesis, evidence, one change at a time
- [[reproduce-before-fixing-verify-after]] — a fix without a repro is a guess
- [[baseline-diff-verification-on-a-red-baseline]] — when the baseline already fails, verify by matching its exit statuses and failure lists after every commit
- [[read-the-last-stack-trace-line-first]] — the frame nearest the fault, not the frame nearest the top
- [[widen-the-race-window-to-reproduce-a-timing-bug]] — sleep between the two lock acquisitions, dump `pg_locks`, and run the forced test on the base branch too
- [[pick-pre-push-tests-by-what-reads-the-changed-rule]] — search the tests for the registry, ids and fixture files a changed rule matches; file names missed both files that failed
- [[2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]] — a pre-push gate fails only under CPU load: a lazy preload inside `beforeAll` counts against `hookTimeout`, and a real request settles after teardown
- [[vitest-flakes-under-cpu-load]] — busy loops to reproduce the flake, then instrument the suspect phase instead of raising the timeout
- [[test-embedded-ui-under-the-hosts-iframe-sandbox]] — serve embedded UI tests with the host's `Content-Security-Policy: sandbox ...` header so iframe restrictions fail in CI rather than live
- [[repro]] · [[RCA]]
- [[measure-alternating-pairs-before-calling-a-regression]] — one run per side is not a slowdown

## Making failures visible

- [[log-placement]] — log at boundaries and decisions, not at every line
- [[2026-10-16-requested-values-empty-after-pair-translation]] — two identical translation sentences made a single-match parse return `requested = null`, so the deviation check was skipped
- [[2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]] — a sharing rule keyed on a digest copied into a second table answered "private" for the file every new task binds, with no error
- [[digest-keyed-rules-go-stale-when-the-file-bytes-change]] — a digest lookup can only miss; test with the identity the entry point hands out

## Design judgement

- [[drawing-module-boundaries]] — boundaries follow change frequency and ownership
- [[yagni-and-designing-for-present-requirements]] — build for the requirement in front of you
- [[2026-10-15-structure-run-parallelism-capacity]] — pool capacity stored on first use made a change of N raise `EXECUTION_RESOURCE_CONFIG_CHANGED`; a `set-capacity` CLI that refuses while permits are held, plus a `runs_ahead` that counts N slots
- [[2026-10-24-yahoo-request-budget-and-daily-bar-store]] — quote-source calls cut from ~21,600 to ~1,250 a day by slot batching, a 180-symbol Redis daily-bar library and a public cache-key convention
- [[2026-11-09-publishing-a-private-notebook-with-redaction-at-sync]] — redaction at the copy step, merged-range masking, a backstop over ten views of the output, and a split between term-level and narrative sensitivity
- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] — separating the 368 ms network setup floor from app latency, differential checking 4,880 API/search outputs, and catching policy changes via rewritten test assertions
- [[sqlite-migrations-must-survive-rollback-and-index-drift]] — refresh derived migration flags on every open and repair stale `sqlite_schema` index SQL before pinned `INDEXED BY` queries run
- [[2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor]] — keeping one session per issue across tracker statuses, splitting on-demand rules by stage, and replacing a deprecated built-in advisor with a guarded read-only subagent
- [[2026-12-25-blog-redesign-built-by-three-agents-on-one-contract]] — real-browser research, three live HTML mocks, deterministic SVG generation as code, and red-baseline diff verification on a 96-file front-end redesign
- [[2026-12-25-rewriting-seventy-notes-so-a-newcomer-can-follow-them]] — a script holds numbers still but a dropped hedge passes it; judge prose on a different model too

## Check-then-act across requests

- [[check-then-delete-needs-the-writers-lock]] — hold the writer's lock across the HEAD and the DELETE

## Review that converges

Open review rounds on rewritten code find new problems every time; a fixed list of conditions can end.

- [[triage-review-findings-then-recheck-a-closed-list]] — fix now, follow-up or accept with a written risk, then recheck only the listed items
- [[test-fixture-must-not-suppress-the-path-under-test]] — a fixture that quiets background work also hides the race in it
- [[look-up-prior-art-before-designing-job-recovery]] — when one mechanism keeps producing races, check the established design before another fix round
- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]] — the case behind all three

## Recoverable multi-step workflows

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]] — frozen snapshot, persisted ids and a server check before abandoning, so a retry never creates a second object
- [[persist-id-before-next-step]] — the ids a client holds bound what the server can hold
- [[2026-10-24-plaid-item-removal-retry-after-verification]] — keep the access token until removal succeeds; orphan queue with 3 tries and abandon on a permanent 4xx, each review round finding a flaw in the last fix

## Pools that wait on each other

- [[2026-11-05-requests-hang-then-fail-in-500-batches]] — sync routes return their connection in a teardown that needs a worker thread; a burst deadlocks the thread pool and the connection pool until `pool_timeout`

## Opposite lock order

- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]] — a downgrade and a 2.0 s dispatcher tick lock two tables in opposite orders; the test outlives the first tick only on slow CI
- [[stop-background-loops-before-migrating-under-a-live-test-app]] — stop the app's loops before DDL in a test, and map the relation OIDs before blaming the change in CI
