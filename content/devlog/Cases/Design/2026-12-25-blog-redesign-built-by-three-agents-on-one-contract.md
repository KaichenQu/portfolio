---
type: case-design
date: 2026-12-25
tags: [design, frontend, react, nextjs, css, multi-agent]
aliases: [blog redesign with parallel agents, copying AI company blog layouts, SVG cover art from Python script, split files so agents never conflict, replacing the sidebar file explorer]
status: solved
publish: true
---
# Blog front-end redesign built by three parallel agents on one contract

In the morning my personal engineering blog went from a left-sidebar file explorer to an editorial top-bar layout, and by the afternoon I'd rejected the first art set, so the covers and the content layout got reworked the same day. I'd already had the art redrawn once when picking a mock because it looked too much like `claude.com`, but I still didn't like it once it was live, and it was finally replaced with flat colour-block covers written as code. Both rounds had several writer agents working in parallel in one worktree, against a contract fixed beforehand on who owned which file. Independent diff and visual reviews closed things out.

The first pass (`KaichenQu/portfolio#33`, 96 files, `+4,722 -1,004`, `/blog` first-load JS 109 kB) started from a survey of nine US AI company blogs, loaded in a real browser on 2026-12-25, and three live HTML mocks. A three-point contract (`.blog-root`, `blog-theme.css` and `PostArt`/`pickArt`) was frozen first, and then three writer agents edited one [[worktree]] with zero conflicts. Before the merge, an independent diff review caught five defects, and comparing `npm test` with the list of tests already failing on `main`, written down in advance, proved zero regressions without skipping or loosening a single test.

![Three parallel writer agents built the blog redesign in one worktree against a shared contract with disjoint file ownership, converging into one integrated build, independent review, and 24-shot live check.](../../Diagrams/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.contract-split.svg)

## Background and constraints

The portfolio repo (`KaichenQu/portfolio`, Next.js 15.5 app router, React 19, Tailwind 3.4, `lucide-react`, Vitest 4.1.5) serves about 145 DevLog notes across `/blog` (English) and `/blog/zh` (Chinese). Before this, the blog pages shared the portfolio's left sidebar with an always-open file explorer, a commit-graph index, and cartoon duck covers under `public/blog/covers/`.

I asked for a redesign modelled on US AI company blogs (and named Claude as the first one to look at). Research first, then rebuild, then deploy automatically, with text, icons and art done together. Four hard constraints bounded the work:

- The portfolio home page (`/`) and project pages could not change.
- No new runtime dependencies. Everything had to use existing packages (`lucide-react`, `next/font/google`, Tailwind 3.4) and static SVG assets. Python tooling could run at authoring time, never during `next build`.
- Every note had to stay reachable from the index, with title and tag search, `?topic=` URL state, `/`, `j`, `k` keyboard shortcuts, tag pages, and the English/Chinese language switch intact.
- Untouched `main` already had five failing tests (269 passing): three in `scripts/publish-devlog.test.mjs` blocked by a local `commit-msg` hook in the test's temp repo, and two 5,000 ms timeouts under load in `src/lib/devlog.locale.test.ts:45` and `src/lib/devlog.test.ts:130`.

## Research findings

A mid-tier reader agent (Sonnet) loaded nine sites in a real browser on 2026-12-25 at 1440 px and 390 px: `claude.com/blog` (redirects to `/resources/articles`), `claude.dev/blog/`, `anthropic.com` (news, engineering, research), `openai.com/news/`, `cursor.com/blog`, `deepmind.google/blog/`, `vercel.com/blog`, and `cognition.com/blog`.

These measured values shaped the layout:

- Navigation uses a top bar on every sampled site except Cognition, which keeps a left nav.
- Index pages pair a lead feature slot (Claude, Cursor, DeepMind) with a 3-column card grid (OpenAI, Vercel), collapsing to one column at 390 px with zero horizontal overflow.
- Article pages use a single reading column between 605 px and 677 px (Claude 633 px, claude.dev 660 px, Anthropic 625 px, OpenAI 669 px, Cursor 645 px, DeepMind 617 px, Vercel 677 px, Cognition 605 px), body text at 15 to 18 px with 1.5 to 1.7 line-height, and figures breaking wider at 769 to 966 px.
- `anthropic.com` and `claude.com` use 20×20 single-path line icons for content type and metadata; `claude.com` pairs each post with a square hand-inked drawing and one flat colour patch.

## Candidate options

Before anything touched `KaichenQu/portfolio`, three parallel agents mocked up three full directions (index and article pages, checked at 390, 673, 884, and 1440 px), put them on one 327 KB comparison page (`variants.html`) and sent it to me through `orca artifacts share` to pick from.

| Dimension | A: Claude Resources (picked) | B: claude.dev | C: OpenAI News |
| --- | --- | --- | --- |
| Feel | Warm editorial, drawn covers | Terminal notebook, high density | White page, sans, centred article title |
| Type | Source Serif 4 head, Instrument Sans UI/body, JetBrains Mono | IBM Plex Mono UI, Instrument Sans body | Inter throughout, JetBrains Mono |
| Palette (light / dark) | `#faf9f5` / `#141413`, near-black ink, hairline borders | Same neutrals, `#c15f3c` accent | White page, gradient covers carry the colour |
| Measure | 640 px | 660 px | 669 px |
| Index | Featured card + 3-to-1 card grid + compact archive rows | `icon · date · title · read-time` rows | Card grid of 1:1 covers |
| Art cost | One cover per post, amortized by a generator | One 16×16 pixel icon per category (cheapest) | One 1:1 gradient 3D-style cover per post |

## Decision

Direction A won. Long debugging and design cases read better in a warm editorial column with serif headlines than in a dense monospace terminal list (Option B), and A's cost of one cover per post gets paid once, in a Python generator, so nobody draws them one by one. Older cases and the secondary sections (techniques, lessons, cheatsheets, glossary) borrow Option B's compact rows, so all ~145 notes stay scannable without 145 large cards.

I looked at the comparison page and confirmed A, with one change to the art:

> Claude风格可以 图可以做类似的 不然太像了

The first set of drawings copied `claude.com`'s ink-and-blob look too closely. `build-art` redrew all 47 covers in the site's own hand, with an ink-blue pen line and hatching, an offset riso colour block in blue, teal, red or leaf, and a mustard rubber duck hidden in every picture. `build-shell` and `build-article` then switched the Notebook tiles and the article illustration tiles to tint from the new drawing palette and removed the leftover `--blog-lavender` and `--blog-peach` tokens. That morning set shipped in `KaichenQu/portfolio#33` and was replaced the same day (see Second round: covers and content layout below).

## Art as code

All 47 SVGs lived under `src/components/blog/art/` and came from a deterministic Python generator committed in `scripts/blog-art/` (`set.py`, `pen.py`). They shipped in the morning and were replaced the same day (see Second round: covers and content layout below).

```sh
uv run --no-project --python 3.14 --with numpy==2.5.5 --with shapely==2.2.0 scripts/blog-art/set.py
```

Running the generator from a clean copy reproduced all 47 SVGs byte for byte, so changing the visual style was just a script edit and a diff. The 47 one-line SVGs came to 138 KB together and rendered as inline SVG on the server, so Next.js builds needed no Python runtime and the browser never received an art map. `pickArt(note)` in `src/lib/blog-art.ts` mapped nine recent cases to drawings about their subject and gave every other note a deterministic `{ name, hue }` from its slug, kind and tags, so that neighbouring posts on the index rarely repeated, and it had unit tests.

## Module breakdown and shared contract

Three writer agents (`build-shell`, `build-article`, `build-art`) ran at the same time in `/Users/kelsonqu/orca/workspaces/portfolio/blog-frontend-redesign` against one brief (`build/BRIEF.md`) that was frozen before dispatch. No two of them edited the same file.

1. Every blog route wraps in `.blog-root`, and all light/dark variables live in `src/components/blog/blog-theme.css`. `build-shell` wrote `blog-theme.css` first so the other two pieces had real token names straight away.
2. `build-art` first created a working stub for `src/components/blog/post-art.tsx` (`PostArt({ note, size, className })` and `Drawing({ name, hue, size })`) so `build-shell` and `build-article` could import and render it without waiting for the 47 drawings.
3. File ownership stayed disjoint across the three pieces:
   - Piece 1 (`build-shell`): `blog-theme.css`, `blog-layout.tsx`, `blog-index.tsx`, `blog-index-interactions.tsx`, `blog-index.css`, `note-list.tsx`, `tag-page.tsx`, `explorer.tsx`, `language-link.tsx`, `topic-filter.ts`, `sidebar-nav.tsx`, blog layout/index/tag `page.tsx`, and their tests.
   - Piece 2 (`build-article`): `note-page.tsx`, `note-body.css`, `src/app/globals.css` (sole owner, moving `#note-body` out), `mermaid.tsx`, `src/lib/devlog.ts`, `src/lib/note-icons.ts`, article `page.tsx`, `src/app/blog/[slug]/opengraph-image.tsx`, and their tests.
   - Piece 3 (`build-art`): `post-art.tsx`, `src/lib/blog-art.ts`, `src/components/blog/art/`, and `scripts/blog-art/`.

Each agent checked its own slice against one shared dev server (`http://localhost:3111`) with a [[Playwright]] screenshot script (`shoot.mjs`) at 390, 673, 884, and 1440 px in light and dark mode, plus scoped `vitest` and `npx tsc --noEmit`. The lead kept `npm run build` and the full `npm test` run for integration.

## Independent review and baseline verification

Once the three pieces had merged into a green production build (`next start` on port 3112, 24/24 screenshots passing), a fresh-context reviewer read the uncommitted diff without seeing the builders' reasoning. It found no blockers and five real defects, all fixed in one rework round.

1. The top-bar "Browse notes" panel stayed open when keyboard focus left its `<nav>`. Fixed and covered with a focus test.
2. Pressing `/`, `j`, or `k` stopped working after Escape, because a keyboard guard returned early whenever any `<button>` held focus. Fixed with four new keyboard tests.
3. `readableClasses` in `src/components/blog/mermaid.tsx` only renamed the first `:::root` on a line, so it missed `A:::root --> B:::root`. Fixed with a global match and a unit test.
4. `.scrollbar-hide` and its empty `@layer utilities` wrapper in `src/app/globals.css` had no users left anywhere in the repo and were removed.
5. Only `src/app/page.tsx` still imported `SidebarNav`, so its off-home blog branch and pinned test were removed, and `@tailwindcss/typography` left `package.json` along with its last user.

For [[regression]] testing, the final `npm test` run was compared item by item with the `main` baseline ([[baseline-diff-verification-on-a-red-baseline]]):

| Run | Result | Breakdown |
| --- | --- | --- |
| `main` baseline | 5 failed, 269 passed | 3 in `scripts/publish-devlog.test.mjs` (local `commit-msg` hook) + 2 timeouts in `src/lib/devlog*.test.ts` |
| Final `npm test` | 4 failed, 360 passed (364 total) | Same 3 in `scripts/publish-devlog.test.mjs` + 1 load timeout in `src/lib/devlog.locale.test.ts` |
| Isolated rerun | 39 passed, 0 failed | `npx vitest run src/lib/devlog.locale.test.ts src/lib/devlog.test.ts` |

## Gates met on the way out

Three local guardrails fired while committing and opening the PR. First, `commit_guard.py` rejected `git add -A`, so paths had to be staged by name (`git add package.json package-lock.json tailwind.config.ts src scripts/blog-art`). Then the local `commit-msg` hook rejected `Closes #32` in the commit message, because issue-closing keywords belong in the PR body.

The third was `commit_guard.py` again, which still rejected `gh pr create` even though a before/after screenshot link (`https://share.orca.dev/a/33exINteyn_X`) was already on line 3 of `pr.md`. `~/.claude/scripts/commit_guard.py:38` turned out to hold a stale regex that only matched `https://share\.onorca\.dev/` while `orca artifacts share` now returns `share.orca.dev`. `curl` showed both hosts returning `200 text/html; charset=utf-8` for the same ID, so the PR body used `share.onorca.dev`, and the stale pattern was reported to me and not quietly edited as part of the site task.

## Verification and result

Commit `8215fe5` (`feat(blog): redesign the blog with a top bar, card index and drawn covers`) opened `KaichenQu/portfolio#33` (closing `#32`) and squash-merged as `714a14142e306aea4a7f37b1a6a643ac630d2c51`.

- Diff: 96 files, `+4,722 -1,004` (tests `+703 -162`, generator `+837`, 47 SVGs 138 KB, two subset share-card fonts 89 KB, product code about `+3,100 -840`).
- Build: `npm run lint` exit 0, `npx tsc --noEmit` exit 0, `npm run build` exit 0 (`/blog` 2.31 kB route JS, 109 kB first-load JS).
- Live check (`https://kelsonqu.com`): deployed after 8 polls; 24/24 screenshots across 6 paths (`/blog`, `/blog/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync`, `/blog/zh`, `/blog/zh/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci`, `/blog/tags/git`, `/`) at 390, 673, 884, and 1440 px printed `scrollWidth == clientWidth` (`ok`). All routes returned HTTP 200, the Open Graph image route returned `200 image/png`, and `/sitemap.xml` returned 200.

## Second round: covers and content layout

A few hours after `KaichenQu/portfolio#33` went live on 2026-12-25, I opened `https://kelsonqu.com/blog` and rejected the art, asking for a pass over the content too:

> 内容也看看 图重做 做的好看点 多用icon 或者生成图

My earlier rule still held (`Claude风格可以 图可以做类似的 不然太像了`). Before any code changed, two fresh-eyes agents that had never seen the pages reviewed the 47 drawings and the content pages at 390 px and 1440 px.

Three image routes were weighed:

| Route | Scope | Decision |
| --- | --- | --- |
| A: flat-block SVG covers built by code | 32 cases and 5 topic maps | Picked |
| B: icons from installed `lucide-react` | All other notes, archive/tag rows, `h2` headings | Picked |
| C: generated raster images | Drop-in cover images | Deferred (writing seat had no image tool; the seat that did was rationed) |

The raster slot (`note.cover`) stayed as a fallback, so a drawn cover wins and a raster only shows when there's no drawn one, which leaves room to drop generated pictures in later. That rule came out of catching a false premise. The art review claimed no note used the raster cover field, but the slots builder checked the tree and found that 25 of 32 cases had one, so a planned deletion turned into the fallback.

The art reviewer's own proof sketch read like bar charts, so the lead drew three reference covers first and froze `briefs/contract.md` from them. Every cover is one file at `src/components/blog/covers/<slug>.svg` with root `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" id="cover">`, rendered through `<use href="file.svg#cover">`. Colour comes only from five inherited CSS custom properties (`--cv-g`, `--cv-m`, `--cv-k`, `--cv-d`, `--cv-o`) set per kind (debug, design, map) and theme. Each picture is 3 to 9 flat pieces, with exactly one clay piece (`--cv-o`) marking the fault, the choice or the hub. Five agents worked in one worktree with disjoint file ownership, three drawing covers (12, 12, and 13 files), one building slots and icons, and one reworking the content renderer.

All the content improvements happen at render time, and no note's Markdown was edited. Lesson sections got a rule panel, code blocks got an Output / Command / SQL / Text label and a copy button, figure dimensions are read from the SVG (130 images in 120 notes), tables and figures became named focusable regions, and diagrams blend into the light surface and invert in dark mode.

Review took four passes. The first was an independent diff review with no blockers and six findings fixed (an uncaught rejected clipboard write, unnamed tab stops on table and figure boxes, Mermaid missing `tabindex`, two wrong code-block labels, two lower-case lesson openings, and a missing test for the share card's colour parser).

Then came the first look review, on the running pages. The 5:2 article banner cropped 40% of the cover's height on 8 posts, three covers were misread (a body, a fast-food sign, a radiation sign), archive and tag rows had lost their pictures with nothing in return, Chinese titles broke inside words, the topic filter only filtered cases, and four icons didn't mean the right thing. The banner became 2:1 with a vertical focus per cover, 9 covers were redrawn, every row got a 40 px icon tile tinted by kind, `note-title.tsx` started breaking Chinese titles between phrases with `Intl.Segmenter("zh-Hans", { granularity: "word" })` and `<wbr>` (CSS `word-break: auto-phrase` does nothing for Chinese in Chromium), the topic filter was extended to every section, and every `h2` got an icon.

In the second look review four of six items passed and two passed partly. The newest post's cover lost its page frame in the 451 × 453 px featured slot and read as a ball on bars, one cover read as a leek and one as a Wi-Fi sign, three Chinese titles still broke badly (`每 30/s`, `加载失/败`, `悄/悄`), and two neighbouring cards were nearly identical.

For round three, 5 covers were redrawn under one added rule, which was to keep the subject and the clay piece inside the central square, x 200 to 1000, and inside a 600-unit vertical band whose centre sets the banner focus. `phrases()` was updated to keep a number with its unit and a run of single characters together (10 of 95 Chinese titles changed, with zero mid-word splits), and all 37 covers were checked on one 2:1 contact sheet. Twelve distinct covers were redrawn across the two rounds. A script bug surfaced along the way too. The cover-sheet script matched the first `--cv-*` rules it found, which were the `.dark` ones, so the "light" sheet came out dark, and that only showed once it was opened.

It all shipped as one [[PR]] (`KaichenQu/portfolio#35`, closing `#34`, squash-merged as `591d4cc`), with a before/after comparison at `https://share.orca.dev/a/CavjawRzkMf8`:

- Diff: 118 files, `+2,480 -1,651` (28 source and test files `+2,030 -650`, 38 cover files `+450`, 52 deleted drawing and generator files `-1,001`).
- Build and tests: `npm run lint`, `npx tsc --noEmit`, and `npm run build` exited 0 (665 static pages; `/blog` 2.91 kB route JS, 115 kB first-load JS). `npm test` ran 398 passing and 3 failing, all in `scripts/publish-devlog.test.mjs` and pre-existing on `main` (the local `commit-msg` hook rejects the fixture's commit messages).
- Layout check (production build): `scrollWidth == clientWidth` on 32 of 32 page-width pairs (8 pages at 390, 673, 884, and 1440 px); clicking a contents entry landed the heading 31.6 px from the top at 1440 px.

## Out of scope

The old cartoon cover files under `public/blog/covers/` and `cover-art.tsx` weren't deleted. Keeping them makes it cheap to go back to picture covers, and they back the raster fallback slot.

Wide diagrams weren't redrawn for phone screens, so a diagram wider than the phone still scrolls sideways inside its box at 390 px.

Three links inside note bodies already pointed to standalone `.html` files that the site has never served (404 before and after), and they were left as they were.

The stale host pattern in `~/.claude/scripts/commit_guard.py` belongs to dotfiles, so the `share.orca.dev` change wasn't mixed into the site PR.

## Lessons

The first mock copied the reference site's illustration style exactly, and I approved the layout but rejected the art, which cost a full redraw of 47 SVGs and a token cleanup across all three pieces. Next time a mock follows another site, it gets its own art from the first round.

The art review said no note used the raster cover field when 25 of 32 cases did, and only checking the tree turned a planned deletion into the drawn-first, raster-fallback rule. So a review's "nothing uses this" needs checking against the directory before it turns into a deletion spec.

Accepting the covers from a 3:2 contact sheet missed the crops in the 2:1 banner and the 451 × 453 px featured slot, which cost two extra redraw rounds, and the sheet script pulling `.dark` variables into the light sheet was also only caught by opening it. Next time I'd review covers inside every real cropped slot and open the generated sheets to check the theme tokens ([[review-delegated-visual-work-by-opening-the-screenshots]]).

Because the five `npm test` failures on `main` were written down before editing, a final run with 4 failures was clear proof of zero regressions, with no skipped or weakened assertions, and I'd measure that baseline first again ([[baseline-diff-verification-on-a-red-baseline]], [[vitest-flakes-under-cpu-load]]).

`.blog-root`, `blog-theme.css` and the `PostArt` stub were in place before the three builders went their separate ways, and there was none of the cross-boundary CSS drift seen in [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]. It still took a fresh-context diff review to catch the keyboard and regex bugs that each builder's local tests had missed. Next time I'd settle the shared interfaces before parallel edits too.

## Related

- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]
- [[2026-11-09-publishing-a-private-notebook-with-redaction-at-sync]]
- [[drawing-module-boundaries]]
- [[baseline-diff-verification-on-a-red-baseline]]
- [[vitest-flakes-under-cpu-load]]
- [[yagni-and-designing-for-present-requirements]]
- [[multi-agent-dead-code-deletion-needs-repo-wide-grep]]
- [[review-delegated-visual-work-by-opening-the-screenshots]]
- [[site-url-constant-is-not-proof-the-host-resolves]]
- [[PR]] · [[worktree]] · [[Playwright]] · [[DOM]] · [[SEO]] · [[regression]]
