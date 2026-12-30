---
type: moc
tags: [moc, debug, design, method]
---
# Debugging and design method

36 notes, grouped by method: how a failure was narrowed down, how a fix was checked, and what
decided a design. The other maps group them by topic.

![Debugging narrows the suspect range, verification compares the same evidence, and design puts rules at the boundaries that own them.](../Diagrams/debugging-and-design-method.mechanism-groups.svg)

## Before and after the fix

- [[pick-pre-push-tests-by-what-reads-the-changed-rule]] — search the tests for the registry, ids and fixture files a changed rule matches; file names missed both files that failed
- [[test-embedded-ui-under-the-hosts-iframe-sandbox]] — serve embedded UI tests with the host's `Content-Security-Policy: sandbox ...` header so iframe restrictions fail in CI rather than live
- [[resting-pointer-fires-pointerover-on-scroll]] — gate hover-to-pause handlers on actual coordinate movement in `pointermove` and test both parked and moved cursors in scroll checks
- [[2026-12-25-long-screenshot-pdf-takes-ocr-past-container-memory]] — the sliced OCR path checked on the two real strips, five runs in a 1200 MB container, peak 710 to 799 MB
- [[repro]] · [[RCA]] · [[bisect]]
- [[measure-alternating-pairs-before-calling-a-regression]] — one run per side is not a slowdown

## Making failures visible

- [[digest-keyed-rules-go-stale-when-the-file-bytes-change]] — a digest lookup can only miss; test with the identity the entry point hands out
- [[probe-every-routed-model-after-deploy]] — probe every routed model with a real request after deploy instead of trusting container health or login status

## Design judgement

- [[2026-10-15-structure-run-parallelism-capacity]] — pool capacity stored on first use made a change of N raise `EXECUTION_RESOURCE_CONFIG_CHANGED`; a `set-capacity` CLI that refuses while permits are held, plus a `runs_ahead` that counts N slots
- [[2026-10-24-yahoo-request-budget-and-daily-bar-store]] — quote-source calls cut from ~21,600 to ~1,250 a day by slot batching, a 180-symbol Redis daily-bar library and a public cache-key convention
- [[2026-11-09-publishing-a-private-notebook-with-redaction-at-sync]] — redaction at the copy step, merged-range masking, a backstop over ten views of the output, and a split between term-level and narrative sensitivity
- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] — separating the 368 ms network setup floor from app latency, differential checking 4,880 API/search outputs, and catching policy changes via rewritten test assertions
- [[sqlite-migrations-must-survive-rollback-and-index-drift]] — refresh derived migration flags on every open and repair stale `sqlite_schema` index SQL before pinned `INDEXED BY` queries run
- [[2026-12-27-hand-written-site-moved-to-astro-with-a-pixel-diff-as-the-referee]] — choosing Astro 7 over Next.js, SvelteKit, Zola and Leptos for an eight-page static site, building a 0-pixel parity kit first as the referee, leaving CSS minification off to preserve `animation-timeline`, and fixing a resting-mouse `pointerover` bug on scroll

## Check-then-act across requests

- [[check-then-delete-needs-the-writers-lock]] — hold the writer's lock across the HEAD and the DELETE

## Review that converges

Open review rounds on rewritten code find new problems every time; a fixed list of conditions can end.

- [[test-fixture-must-not-suppress-the-path-under-test]] — a fixture that quiets background work also hides the race in it
- [[look-up-prior-art-before-designing-job-recovery]] — when one mechanism keeps producing races, check the established design before another fix round
- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]] — the case behind both

## Recoverable multi-step workflows

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]] — frozen snapshot, persisted ids and a server check before abandoning, so a retry never creates a second object
- [[2026-10-24-plaid-item-removal-retry-after-verification]] — keep the access token until removal succeeds; orphan queue with 3 tries and abandon on a permanent 4xx, each review round finding a flaw in the last fix

## Pools that wait on each other

- [[2026-11-05-requests-hang-then-fail-in-500-batches]] — sync routes return their connection in a teardown that needs a worker thread; a burst deadlocks the thread pool and the connection pool until `pool_timeout`

## Opposite lock order

- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]] — a downgrade and a 2.0 s dispatcher tick lock two tables in opposite orders; the test outlives the first tick only on slow CI
- [[stop-background-loops-before-migrating-under-a-live-test-app]] — stop the app's loops before DDL in a test, and map the relation OIDs before blaming the change in CI
