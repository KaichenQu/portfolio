---
type: case-design
date: 2026-12-27
tags: [design, frontend, astro, typescript, playwright, multi-agent]
aliases: [hand-written HTML moved to Astro, pixel diff parity kit migration, resting mouse pointerover on scroll, Astro vs Next.js Zola Leptos, CSS minifier breaks animation-timeline]
status: solved
publish: true
---
# Hand-written site moved to Astro with a pixel diff as the referee

The company site was hand-written HTML held together by about 900 lines of custom Node build scripts, including one that generated the English pages by pattern-matching the Chinese HTML against a JSON translation file. A new homepage, a product page and a careers page were waiting in two stacked, unmerged [[PR|pull requests]]. When I asked whether this was a modern framework at all, I asked to move the site to TypeScript or Rust inside those same two pull requests, fast, with several agents working in parallel and a local dev server I could start myself.

I picked Astro 7 with strict TypeScript because the site is eight static pages, so Astro ships zero framework JavaScript while letting the existing markup, stylesheets and scripts move over without a UI-library rewrite, and its build toolchain underneath is written in Rust. A visitor had to see no difference, so I had the old build frozen and a pixel, [[DOM]] and static-file parity kit built first, then ran parallel worker branches against that referee. The work ran from 15:47 to 20:21 on 2026-12-27, cut transfer size on every page and caught a resting-mouse hover bug on mobile before merge.

## Method

The site has four pages (home, product, careers and credits) in Chinese and English, eight static HTML pages in total, with interactive scripts for a scroll-driven hero lens, an animated platform diagram, a WebGL team globe, product demonstrations and a local video. Every page repeated the same document head, header, footer and language switch, and any Chinese markup edit risked breaking the script that generated the English HTML.

Three constraints governed the migration. First, the rendered pages had to stay visually and behaviourally identical to the old build, apart from an intentional shortening of the header menu from seven links to two. Second, the migration had to land inside the two stacked pull requests already open, not turn into a multi-week rewrite. Third, all existing browser checks and release checks had to carry over with their assertions intact, and I needed a local dev server I could start directly.

![The old static build was frozen as the oracle for a parity kit checking pixels, DOM and static files across five window sizes, and parallel worker branches ported pages, gates and optimisations against that referee before whole-site and live checks.](../../Diagrams/2026-12-27-hand-written-site-moved-to-astro-with-a-pixel-diff-as-the-referee.parity-pipeline.svg)

1. Freeze the old build's output as a read-only oracle and build a parity kit in [[Playwright]] against it. Every candidate build is checked three ways: exact pixel comparison across all eight pages at five window sizes, [[DOM]] comparison of tags, attributes and text without running page scripts, and byte-for-byte checks on the non-page static files.
2. Split the port across separate worker branches in parallel [[worktree|worktrees]]: the Astro scaffold and shared page shell, the parity kit, the homepage, the product page, the automated test gates, the news content collection, and the build and browser-check tooling.
3. Converge everything onto one integration branch, then run three optimisation passes (stylesheets, homepage scripts and product scripts), a comments pass, two independent reviews, a final whole-site check and a post-deploy live check.

Several structural choices kept the new codebase smaller and stricter than the old one:

- The page shell (document head, header, footer and language switch) is written once and shared by all eight pages.
- Chinese and English copy sit side by side in typed modules, so a missing translation fails the type check instead of slipping past a pattern-matching script.
- Every page script and all build, release and browser-check scripts are written in strict TypeScript.
- The release manifest check stayed, listing and verifying every shipped file.
- Stylesheet minification stayed off. Turning on Astro 7's built-in LightningCSS minifier saved roughly 5 to 6 KB gzipped on the main pages and even passed the reduced-motion pixel check, but it folded `animation-timeline` into the `animation` shorthand. Chromium rejects that shorthand and drops the declaration, which broke the homepage's scroll-driven animations, so correctness beat a few kilobytes.
- The WebGL globe and the homepage film poster now load only when the reader scrolls near them, taking both off the initial load.

## Options

A research worker surveyed five candidates on 2026-12-27, measuring clean starter lockfiles, default static output bytes, GitHub activity over the previous three months and fit against the existing codebase.

| Candidate (language) | Licence | Latest release and 3-month commits | Starter size and default static JS/WASM | i18n and content | Fit for existing pages |
| --- | --- | --- | --- | --- | --- |
| Astro (TypeScript) | MIT | 7.5.3 (534 commits) | 283 npm packages; 0 B JS | Built-in i18n routing; native typed content collections | HTML-like templates; CSS, media and scripts port directly |
| Next.js (TypeScript) | MIT | 16.5.3 (1,759 commits) | 66 npm packages; 572.2 KB raw / 176.1 KB gz JS | Manual in static export; manual content layer | HTML rewrites to React JSX; DOM scripts need `useEffect` wrappers |
| SvelteKit (TypeScript) | MIT | 3.7.0 (356 commits) | 72 npm packages; 84.9 KB raw / 33.4 KB gz JS | Plugin or manual routes; manual content layer | HTML becomes `.svelte`; DOM scripts wrap in `onMount` |
| Zola (Rust) | EUPL-1.2 | v0.23.6 (11 commits) | 1 binary, 0 npm deps; 0 B JS | Native multilingual and Markdown sections | HTML rewrites to untyped Tera templates; no TypeScript bundling |
| Leptos (Rust) | MIT | 0.8.23 (193 commits) | 180 Cargo crates; ~100 KB raw / ~25 to 35 KB gz WASM (cited) | Community crate; manual Markdown step | HTML rewrites to Rust macros; canvas and DOM scripts need `web-sys` FFI |

Astro won on three counts. The site is static content, and Astro outputs plain HTML with zero framework runtime in the browser, whereas Next.js static export ships 176.1 KB gzipped of runtime JavaScript and SvelteKit ships 33.4 KB gzipped by default. Astro templates are close enough to plain HTML that our markup, global stylesheets and interactive scripts moved over without being wrapped in React or Svelte lifecycle hooks. Astro 7 also uses TypeScript for authoring while running on a Rust-based toolchain underneath, which answered the TypeScript-or-Rust ask without introducing Rust application code where no sibling repository uses it.

Zola was ruled out because it has no TypeScript bundler for the interactive scripts, uses untyped Tera templates, carries an EUPL-1.2 licence and moves slowly. Leptos was ruled out because rewriting bespoke canvas, WebGL and scroll-driven scripts through WASM and `web-sys` would add download and parse cost on first load with no benefit for static pages.

## Three problems

Three real problems surfaced during integration, final verification and the live check, and each had a clear cause once isolated.

First, right after merging the homepage optimisation branch, an automated test went red. That test enforces a rule that a page must name every script it runs, so no script may request another on its own. The new lazy-loading script imported the globe library and its runner from paths written inside the script. The gate was right, so we fixed the code: the canvas element names both files in data attributes and the script loads what the page names, keeping the release closure intact.

Second, the final whole-site check failed five times out of five on the homepage browser suite, on the phone window only, where the animated platform diagram timed out waiting to start its loop. An earlier step of the check clicked a menu link and left the mouse parked. When a later step scrolled the diagram into view, the engineer node slid under that resting mouse, the browser fired `pointerover`, and the handler read it as a visitor pointing at the node and held the loop so the first lap never began. The handler had behaved that way since it was written, and shortening the header menu from seven links to two moved the clicked link onto the exact landing height of the node. The fix records the last pointer coordinates in `pointermove` and holds the loop only when the pointer has actually moved onto a node. Repeating that step 40 times per window confirmed it:

| Window | Before the fix | After the fix |
| --- | --- | --- |
| Phone (390x844) | 40 of 40 failed | 0 of 40 failed |
| Desktop (1440x900) | 0 of 40 failed | 0 of 40 failed |

Third, the post-deploy live check flagged one aborted video request on the English homepage in the phone window. Ten fresh browser runs settled it: the browser starts fetching the video with a byte range request when it scrolls into view, cancels the connection if the stepped scroll moves the video back out of view, and resumes from the exact same byte offset with a follow-up range request when the video returns. The video played with no error in all ten runs.

## Result

First-visit loading was measured as the median of three runs against the old site and the new build (in separate sessions, so small timing shifts include session noise):

| Page | Window | Requests | Transfer (KB) | LCP (ms) | Load (ms) |
| --- | --- | --- | --- | --- | --- |
| Home | Desktop | 26 -> 32 | 714.9 -> 676.3 | 52 -> 40 | 53 -> 50 |
| Home | Phone | 21 -> 27 | 562.3 -> 523.7 | 680 -> 580 | 1570 -> 1248 |
| Home (English) | Phone | 18 -> 25 | 427.1 -> 390.1 | 676 -> 556 | 947 -> 998 |
| Product | Desktop | 35 -> 22 | 787.6 -> 441.1 | 52 -> 48 | 53 -> 31 |
| Product | Phone | 23 -> 18 | 497.8 -> 349.6 | 680 -> 620 | 1385 -> 1141 |
| Product (English) | Desktop | 29 -> 18 | 512.7 -> 237.4 | 64 -> 40 | 54 -> 41 |

Two numbers got worse and stayed that way deliberately. Homepage request count rose from 26 to 32 on desktop because one bundled script was split into small per-section modules, and the English homepage's load event on phone went from 947 to 998 ms even though transfer dropped by 37 KB and LCP dropped by 120 ms.

On parity, pixel differences appeared only in the top header bar (1,885 to 2,298 pixels depending on the window, 0 on narrow and phone, from shortening the menu from seven links to two) and inside the product page's first picture (0.31 to 0.80% of pixels, re-cut from a larger source for responsive sizing). All other pages matched at 0 differing pixels on narrow and phone viewports. DOM differences were limited to the shortened menu and deliberate changes such as data attributes for lazy-loaded scripts, non-breaking spaces before units and responsive image attributes.

| Check or metric | Result |
| --- | --- |
| Automated tests | 14 before -> 46 after (46 of 46 passing) |
| Type check | 82 files, 0 errors, 0 warnings, 0 hints |
| Release manifest | 161 files, 48.02 MB verified |
| Change size | 277 files, +17,641 / -4,569 lines |
| Scroll smoothness | Worst frame 50.1 ms against 100 ms limit (0 frames over 100 ms) |
| Live re-check | 8 of 8 pages HTTP 200; 0 page, console or request errors across 16 page-and-window checks |

## Lessons

Build a visual and structural parity kit before starting a migration, and pair it with interactive motion checks. Having the parity kit first let every parallel branch verify itself without debating whether a page looked close enough, but the reduced-motion pixel check still passed when LightningCSS broke scroll-driven animations, and only the full interactive homepage check caught that.

Don't treat `pointerover` as user hover intent when page content can scroll under a stationary cursor. A browser test that clicks a link and leaves the mouse parked will only trip over such a bug by accident when layout geometry shifts. Next time I write a hover-to-pause handler, I'll gate it on actual coordinate movement from the start; the rule for future agent sessions is in [[resting-pointer-fires-pointerover-on-scroll]].

When an optimisation trips a strict manifest or script-naming gate, fix the code instead of punching a hole in the gate. Putting the lazy-loaded globe's paths in data attributes took minutes and kept the release closure complete and visible in HTML.

## References

- Parity kit setup: five window sizes (1440x900, 1280x640, 1098x1111, 800x1000, 390x844), 137 non-page static files; reached a 0-pixel noise floor against the oracle in about 11 s for 40 screenshots under reduced motion with eager image decoding and sequential capture
- Astro 7 Rust toolchain underneath: Vite 8, Rolldown, Oxc and LightningCSS; CSS minification stays off because LightningCSS folds `animation-timeline` into the `animation` shorthand
- Hover bug details: earlier click parked the mouse at (195, 148); fix compares `(clientX, clientY)` in `pointermove` rather than `movementX` / `movementY` because Playwright WebKit sends `pointermove` to a resting pointer and reports `0` for synthetic movement deltas
- Live video range-request check: stepped scroll cancelled after 360,448 bytes in two of five Chinese homepage runs and resumed from the same byte offset
- Timeline on 2026-12-27 (local time): framework research 15:47, first scaffold brief 16:27, final whole-site check 19:54, merged 20:04, deploy finished around 20:11 (6 min 45 s), live re-check 20:21

## Related

- [[resting-pointer-fires-pointerover-on-scroll]]
- [[check-build-determinism-before-comparing-bundle-bytes]]
- [[pointer-media-after-touch-emulation-differs-on-linux-headless]]
- [[review-delegated-visual-work-by-opening-the-screenshots]]
- [[Playwright]] · [[DOM]] · [[PR]] · [[worktree]] · [[regression]]
