---
type: moc
tags: [moc, frontend, react, css, three]
---
# Frontend

27 notes. The threads are about state that outlives the render.

![Resetting React state leaves a useLoader error cached, so the retry needs to evict that entry to reach the loader again.](../Diagrams/frontend.state-boundaries.svg)

## Cached failure

A failed load that gets cached looks exactly like a UI bug, because the retry path never reaches the loader.

- [[retry-ui-must-evict-suspense-error-cache]] — resetting React state is not enough; evict the cache entry

## CSS ownership across agents

- [[multi-agent-dead-code-deletion-needs-repo-wide-grep]] — file ownership says who writes a file, never who uses whose class

## Persisted client state across a multi-step chain

- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]] — the case: ids held in `sessionStorage` bound what the server can hold, so recovery and abandon read local state first

## Proving a cleanup changed nothing

The build was not repeatable, so "no change" had to be measured against repeated baseline runs.

- [[check-build-determinism-before-comparing-bundle-bytes]] — one commit built five times gave two outputs; dropping `export` stopped rolldown inlining a constant
- [[2026-12-27-hand-written-site-moved-to-astro-with-a-pixel-diff-as-the-referee]] — hand-written HTML site moved to Astro 7 and strict TypeScript in one evening with a 0-pixel parity kit (pixels, DOM, 137 static files across 5 viewports) built first as the referee

## Capability queries in headless browsers

Hover and pointer media are reported by the platform, so a test that toggles them is tied to the machine it ran on.

- [[pointer-media-after-touch-emulation-differs-on-linux-headless]] — after touch emulation ends, Linux headless Chromium reports `pointer: none`; emulate a media feature instead
- [[resting-pointer-fires-pointerover-on-scroll]] — a resting pointer receives `pointerover` when scroll slides an element under it; gate hover-to-pause on actual coordinate movement in `pointermove`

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

- [[SPA]] · [[R3F]] · [[Idempotency key]] · [[Lease]] · [[Playwright]] · [[SEO]] · [[DNS]] · [[HLS]] · [[VMAF]]
