---
type: moc
tags: [moc, frontend, react, css, three]
---
# Frontend

31 notes. The smallest cluster, and its threads are about state that outlives the render.

![Resetting React state leaves a useLoader error cached, so the retry needs to evict that entry to reach the loader again.](../Diagrams/frontend.state-boundaries.svg)

## Cached failure

A failed load that gets cached looks exactly like a UI bug, because the retry path never reaches the loader.

- [[2026-07-13-stl-viewer-retry-button-does-nothing]] — the case
- [[useloader-failures-are-cached-forever]] — R3F `useLoader` / suspend-react cache errors permanently
- [[retry-ui-must-evict-suspense-error-cache]] — resetting React state is not enough; evict the cache entry

## CSS ownership across agents

- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]] — four agents, disjoint file sets, one shared class
- [[2026-12-25-blog-redesign-built-by-three-agents-on-one-contract]] — three parallel agents in one worktree on a frozen `.blog-root` / `blog-theme.css` / `PostArt` contract; 96 files, 47 generated SVGs, independent review caught 5 defects
- [[multi-agent-dead-code-deletion-needs-repo-wide-grep]] — file ownership says who writes a file, never who uses whose class

## Persisted client state across a multi-step chain

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]] — the case: ids held in `sessionStorage` bound what the server can hold, so recovery and abandon read local state first
- [[persist-id-before-next-step]] — write each server id to durable storage before the request that depends on it

## Proving a cleanup changed nothing

The baseline was already red and the build was not repeatable, so "no change" had to be measured against repeated baseline runs.

- [[baseline-diff-verification-on-a-red-baseline]] — compare exit status and failure lists against the baseline run instead of requiring green
- [[check-build-determinism-before-comparing-bundle-bytes]] — one commit built five times gave two outputs; dropping `export` stopped rolldown inlining a constant

## Capability queries in headless browsers

Hover and pointer media are reported by the platform, so a test that toggles them is tied to the machine it ran on.

- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]] — the case: two motion tests green on macOS, red on the Linux runner, found only by the full tier on the integration branch
- [[pointer-media-after-touch-emulation-differs-on-linux-headless]] — after touch emulation ends, Linux headless Chromium reports `pointer: none`; emulate a media feature instead

## Frontend tests that fail under load

Both failures below pass on an idle machine and reproduce only with CPU spinners running.

- [[2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]] — the case: a 451-module lazy preload inside `beforeAll` blows the 15 s `hookTimeout` under load, and an un-stubbed real `fetch` settles after the test environment is torn down
- [[vitest-flakes-under-cpu-load]] — busy loops to reproduce, `performance.now()` and the module-evaluation count to instrument, and the sibling that does not fail to name the mechanism

## Initial load and render deferral

Cutting bundle weight on signed-out routes, starting data fetches beside route code, and deferring chart and row-tooltip work until needed.

- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] — signed-out bundle 339 KB to 155 KB, first API call 1,486 to 764 ms, row tooltips 1,260 to 64 triggers; throttled pool tab paint 3,945 to 1,727 ms

## Publishing private content

The browser can hide text but cannot remove it; redaction belongs where the text is copied.

- [[2026-11-09-publishing-a-private-notebook-with-redaction-at-sync]] — the case: a private vault published to a public Next.js repo, masked at sync time with fail-closed checks, ten notes held back
- [[site-url-constant-is-not-proof-the-host-resolves]] — canonical, `og:image` and sitemap URLs built from a host with no DNS record

## State shared between tabs

- [[check-then-delete-needs-the-writers-lock]] — hold the writer's lock across the HEAD and the DELETE

## Embedded UI in sandboxed iframes

- [[test-embedded-ui-under-the-hosts-iframe-sandbox]] — match the host's iframe sandbox in tests before writing the first one

## Terms

- [[SPA]] · [[R3F]] · [[Idempotency key]] · [[Lease]] · [[Playwright]] · [[SEO]] · [[DNS]]
