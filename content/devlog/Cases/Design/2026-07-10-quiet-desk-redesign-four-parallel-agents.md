---
type: case-design
date: 2026-07-10
tags: [design, frontend, react, css, multi-agent]
aliases: [parallel subagents redesign UI, split work by file ownership, trading app restyle, dark mode chart not updating, shared css class conflict]
status: solved
publish: true
---
# PriceAction-AB "Quiet Desk" site-wide redesign: four parallel agents and where it broke

I wanted a full visual redesign of PriceAction-AB, a trading workstation [[SPA]] built on React and plain CSS custom properties, with no Tailwind, one CSS file per pane and `tokens.css` as the single source of tokens. The coordinator (the main session) froze the foundation layer first, then dispatched four parallel subagents that split the panels by file ownership.

The split by files caused a problem too. The heatmap's mode switcher lost all its styling because one agent deleted shared classes from its own file as dead code without searching the whole repo, while another agent's component still used them. The coordinator fixed it by moving the base rules into `base.css`, which every pane shares.

## Background and constraints

The hard constraint was no Tailwind and no CSS-in-JS, so the existing architecture stayed, with one CSS file per pane and `tokens.css` as the single token source, since what's being built is a dense trading desk and not a marketing page. What I asked for was to unify the visuals under a design language called "Quiet Desk", and round two also carried functional changes (NY-timezone axis, portfolio dashboard, watchlist v2, BYO-LLM).

The coordinator first rewrote `web/src/styles/tokens.css` (both themes), `web/src/styles/base.css` and the font loading in `web/index.html`, and treated those as a frozen foundation. Then it wrote `docs/design/quiet-desk-brief.md` as the single spec every agent reads, and only after that dispatched the subagents. The order was deliberate, because without a frozen foundation four agents would each invent their own token usage and the visuals couldn't converge.

## Options considered

### Option A: one agent, panels in sequence
Here a single session works through the panels one at a time, so there are no conflicts between agents and no file-ownership split to design. But there are a lot of panels (shell/login, live workstation, screener/heatmap/shot, chat/modals), and doing them serially stretches the timeline badly. The coordinator also turns into one large agent, which throws away the point of having parallelism at all.

### Option B: four parallel agents, split by mutually exclusive file ownership (chosen)
Shell/login goes to one agent (sonnet), the live workstation to one (opus, since it has the heaviest chart logic), screener + heatmap + shot to one (sonnet), and chat + modals to one (haiku, the lightest UI work). The four file sets don't overlap. That gives 4x parallelism, and each group has a single responsibility, which makes review easy. The cost is that file ownership guarantees "who writes which file" but it can't guarantee "who uses whose class", so a shared CSS class such as a segmented control crosses ownership boundaries with nobody watching it. That later turned into a real bug (bug 4 below).

## Decision

I went with Option B and added two mechanisms to hold down the cost of the split.

1. Every agent verifies its own work. After finishing its file set, it has to take Playwright screenshots in light and dark themes at 1600x950 (desktop) and 390x844 (mobile), run `npx tsc --noEmit`, and review its own output before reporting done.
2. The coordinator reviews everything in one place and sends work back. Once all the screenshots are in, it compares them side by side, and when something's wrong it resumes the same agent, which still has its own context, so no fresh one gets started. There were two rounds of rework.

## Design language: Quiet Desk

The spec lives in `docs/design/quiet-desk-brief.md`, and all four agents implement against it.

- White cards (`--panel`/`--border`) sit on a neutral background (`--bg`) with a 12px radius (`--radius`) and soft ink-tinted shadows, so there are no full-bleed panels welded together by hard 1px borders.
- The primary action button is a charcoal pill (`--primary`), and indigo (`--accent`) is reserved for links, focus states, selected states and the 20-EMA line. Purple (`--mentor`) belongs to the AI mentor's voice (chat bubbles, analysis-stream accents) and is never borrowed for anything else.
- UI body text is Inter, and every number, price, timestamp and ticker is IBM Plex Mono. Instrument Serif is rationed to the login headline and at most one empty-state line per panel, and it's banned from panel titles and buttons.
- Frosted glass goes only on overlays, as `backdrop-filter: blur(16px) saturate(1.4)`, each paired with an `@supports not (backdrop-filter: blur(1px))` fallback (`web/src/styles/chat.css:82-88`, `web/src/styles/live.css:141-146`, `web/src/styles/modals.css:90-94`).

## Ownership split

```mermaid
flowchart TB
  F["Coordinator<br/>tokens.css + base.css + brief"]
  A1["shell/login<br/>sonnet"]
  A2["live workstation<br/>opus"]
  A3["screener+heatmap+shot<br/>sonnet"]
  A4["chat+modals<br/>haiku"]
  V["Own Playwright screenshots<br/>2 themes x 2 viewports + tsc"]
  R["Coordinator screenshot review<br/>2 rework rounds (resume same agent)"]
  F --> A1 & A2 & A3 & A4
  A1 --> V
  A2 --> V
  A3 --> V
  A4 --> V
  V --> R
  classDef fix fill:#fdd
  class R fix
```

Standalone version with pan/zoom, light/dark, and PNG/SVG export: [2026-07-10-quiet-desk-redesign-four-parallel-agents.html](2026-07-10-quiet-desk-redesign-four-parallel-agents.html)

## Round-two functional changes

- On the NY-timezone axis, `lightweight-charts` renders ticks in UTC internally, so the data itself is never timezone-converted and only the presentation layer reformats it with `Intl.DateTimeFormat({ timeZone: 'America/New_York' })`. Both `localization.timeFormatter` and `timeScale.tickMarkFormatter` accept a custom formatter (defined at `web/src/components/Chart.tsx:79`, wired in at `:136` and `:138`).
- The heatmap panel was rebuilt as a portfolio dashboard. A new `GET /api/spark` (`server/routes/public.js:69`) proxies Yahoo daily-close data with an in-memory cache of `SPARK_TTL_MS = 10 * 60_000` (`server/routes/public.js:18`) and a cap of 40 symbols per request (the `.slice(0, 40)` at `:70`), and the client computes an equal-weight P&L% curve from `entry_record`.
- In Watchlist v2, ticker icons come from `raw.githubusercontent.com/nvstly/icons` and fall back to an initial-letter monogram when the fetch fails. Adding a symbol validates through the quotes endpoint, and AI-recommended symbols from `/api/picks` can be added in one click.
- The DS-flash/DS-pro segmented control was removed, because there's only the pro tier now and nothing to switch between.
- For BYO-LLM (bring your own LLM provider), `SettingsModal` writes `localStorage['ab-llm-custom']`, `/api/chat` accepts an `llm` override field, `sanitizeLlmOverride` at `server/llm.js:40` validates and scrubs it, and `server/routes/chat.js:165-166` adds a `POST /api/llm-test` probe endpoint. A deliberately wrong test key was used to grep the server logs and confirm the key never gets logged.

## Bugs and diagnosis

### Bug 1: dark mode not reaching the chart canvas

Switching to the dark theme changed every part of the UI except the chart, where candles, grid and watermark stayed on the light palette. That's because `ThemeContext` flips the `data-theme` attribute on `document.documentElement` inside its own `useEffect`, and React runs child effects before parent effects, so the effect in `Chart.tsx` ran first and read the value from before the flip.

The fix is at `web/src/components/Chart.tsx:41`, where `readPalette()` now idempotently calls `setAttribute('data-theme', theme)` itself before `getComputedStyle`, so it no longer depends on `ThemeContext`'s effect ordering.

### Bug 2: heatmap tile stretched across the row

When a sector contained only one stock, its tile filled the entire row, which at a glance looked like a rendering failure. `.heat-tile { flex: 1 1 120px }` had no `max-width`, so when a row held few tiles, flex-grow handed all the leftover space to one of them.

The fix was to add a `max-width` and distribute flex-grow in proportion to percentage change. Round two's fixed-height, ledger-style portfolio dashboard later replaced that fix wholesale, see `web/src/styles/heatmap.css`.

### Bug 3: stray hairlines inside the empty-state chart card

With the chart in its no-data empty state, a few thin lines that shouldn't have been there were still visible inside the card. `lightweight-charts` maintains its own canvases with independent stacking, and it draws axis tick marks and the watermark at a later DOM position, so they landed over the empty-state overlay added afterwards, which had no `z-index`. Giving `.chart-empty` a `z-index: 2` and a background color fixed it, at `web/src/styles/live.css:101`.

### Bug 4: shared CSS deleted across an ownership boundary (the lesson worth keeping)

The heatmap panel's mode switcher rendered as unstyled squares welded together. While removing the model switcher control, the live-workstation agent had deleted `.seg-ctrl`/`.seg-btn` from `live.css`, its own file, as dead code. But `SectorHeatmap.tsx`, a file owned by a different agent, still used both classes. `heatmap.css` only carried overrides for them (`.heat-toolbar .seg-ctrl`, `.heat-toolbar .seg-btn`), so once the base rules were gone the overrides had nothing to attach to and the switcher became a bare element with no base styling.

The "dead code" call was made by grepping only the files the agent owned, with no repo-wide search. A file-ownership split settles "who writes which file" but never "who uses whose class", so a shared UI recipe that crosses an ownership boundary has no natural gatekeeper. The coordinator moved the segmented control's base rules into `base.css`, the layer every pane shares, at `web/src/styles/base.css:43-51`, and left `heatmap.css` with only the overrides at `:62-63`.

### Bug 5: doubled prefix from one-click watchlist add

Adding a symbol from `/api/picks` in one click produced watchlist keys like `NASDAQ:NASDAQ:AAPL`. The symbols `/api/picks` returns are sometimes already in `EXCHANGE:TICKER` form, and the Watchlist side prepended `NASDAQ:` unconditionally. Now it only prepends when there's no `:`, at `web/src/components/Watchlist.tsx:211` (`sym.includes(':') ? sym : \`NASDAQ:${sym}\``).

### Bug 6: 1px misalignment of the SessionRibbon cursor label

On the session progress bar, the label marking the current time sat visibly higher than the phase band it belonged to. Measuring with `getBoundingClientRect()` put the label at `y=63` and the band at `y=64`, a 1px gap. `.ribbon-cursor-label` was set to `top: -1px`, which started it 2px before the band, and the fix was to change it to `top: 1px`, at `web/src/styles/ribbon.css:115`.

## Not done (YAGNI)

I didn't bring in an automated visual regression tool such as Percy or Chromatic, and acceptance was the coordinator comparing Playwright screenshots by hand. With four agents and two rework rounds, manual comparison is cheap enough that tooling wouldn't pay for itself.

I didn't make a cross-agent inventory of shared classes either, or a lint rule to enforce one. What came out of this breakage is a convention ("shared recipes live in the shared file"), and no tooling enforces it.

## Lessons and tricks

The mistake here was calling something dead code after searching only the files that agent owned. Next time agents split work by file ownership, a deletion needs a repo-wide grep first, and anything reused across panels, like a segmented control, goes into the shared layer (`base.css`) from the start so it can't sit in one agent's own file looking locally dead. I've distilled this into [[multi-agent-dead-code-deletion-needs-repo-wide-grep]].

The coordinator has to freeze the foundation layer (tokens, base styles, fonts) before dispatching any subagent, and write it down as one spec every agent reads (`quiet-desk-brief.md`), or parallel edits will drift apart in the details.

A subagent's self-verification has to cover the dimensions that actually vary. Here it covered two themes x two viewports plus type checking, but it didn't cover class dependencies across files, which is exactly the blind spot bug 4 fell into.

Canvas rendering libraries like `lightweight-charts` don't understand CSS custom properties, so token values have to be read in JS via `getComputedStyle` and passed in by hand. They also manage several canvases with independent stacking, which produces layering surprises, and bugs 1 and 3 are both of that shape.

## Verification

`npx tsc --noEmit` was fully clean, `vite build` passed and Playwright e2e was 7/7. Two of those assertions were rewritten because they tested functionality deliberately removed in this pass (the model segmented control, the old watchlist toggle class), so they weren't regressions. There were nine conventional commits:

```
7a5962b docs(design): add quiet desk redesign brief
0ac290d feat(web): quiet desk design tokens, fonts, and shared base styles
af0dec9 feat(llm): custom provider override with settings modal and /api/llm-test
cf9701e feat(web): redesign shell navigation and login brand moment
b75ee42 feat(api): add /api/spark yahoo daily-close proxy for portfolio curve
b9a2511 feat(web): portfolio dashboard with equity curve, redesign screener and shot panes
de44969 feat(web): redesign live workstation, NY time axis, watchlist v2 with icons and AI add
1f8f3dc feat(web): frosted chat widget and overlay modals redesign
1e4c390 test(e2e): cover settings modal and watchlist drawer, drop removed model toggle
```

## Related

- [[multi-agent-dead-code-deletion-needs-repo-wide-grep]]
- [[SPA]]
- [[TTL]]
- [[e2e]]
- [[LLM]]
