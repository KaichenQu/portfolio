---
type: case-design
date: 2026-12-25
tags: [design, frontend, react, nextjs, css, multi-agent]
status: solved
publish: true
---
# Blog front-end redesign built by three parallel agents on one contract

==`https://kelsonqu.com/blog` was rebuilt from a left-sidebar file explorer into an editorial top-bar blog in one [[PR]] (`KaichenQu/portfolio#33`, 96 files, `+4,722 -1,004`, `/blog` first-load JS 109 kB). Three parallel writer agents edited one [[worktree]] with zero edit conflicts because a three-point contract was frozen before dispatch: one `.blog-root` scope class, one token file (`blog-theme.css`), and two drawing interfaces (`PostArt` and `pickArt`).==

The design started from a real-browser survey of nine US AI company blogs loaded on 2026-12-25 and three live HTML mocks. Before merge, an independent diff review caught five defects, and comparing `npm test` against a pre-recorded red `main` baseline proved zero regressions without skipping any test.

![Three parallel writer agents built the blog redesign in one worktree against a shared contract with disjoint file ownership, converging into one integrated build, independent review, and 24-shot live check.](../../Diagrams/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.contract-split.svg)

## Background and constraints

The portfolio repo (`KaichenQu/portfolio`, Next.js 15.5 app router, React 19, Tailwind 3.4, `lucide-react`, Vitest 4.1.5) serves about 145 DevLog notes across `/blog` (English) and `/blog/zh` (Chinese). Previously, blog pages shared the portfolio's left sidebar with an always-open file explorer, a commit-graph index, and cartoon duck covers under `public/blog/covers/`.

The owner asked for a redesign modelled on US AI company blogs (naming Claude first): research first, then rebuild, then deploy automatically. Four hard constraints bounded the work:

- The portfolio home page (`/`) and project pages could not change.
- No new runtime dependencies. Everything had to use existing packages (`lucide-react`, `next/font/google`, Tailwind 3.4) and static SVG assets. Python tooling could run at authoring time, never during `next build`.
- Every note had to stay reachable from the index, with title and tag search, `?topic=` URL state, `/`, `j`, `k` keyboard shortcuts, tag pages, and the English/Chinese language switch intact.
- Untouched `main` already had five failing tests (269 passing): three in `scripts/publish-devlog.test.mjs` blocked by a local `commit-msg` hook in the test's temp repo, and two 5,000 ms timeouts under load in `src/lib/devlog.locale.test.ts:45` and `src/lib/devlog.test.ts:130`.

## Research findings

A mid-tier reader agent (Sonnet) loaded nine sites in a real browser on 2026-12-25 at 1440 px and 390 px: `claude.com/blog` (redirects to `/resources/articles`), `claude.dev/blog/`, `anthropic.com` (news, engineering, research), `openai.com/news/`, `cursor.com/blog`, `deepmind.google/blog/`, `vercel.com/blog`, and `cognition.com/blog`.

Measured values that shaped the layout:

- Navigation uses a top bar on every sampled site except Cognition, which keeps a left nav.
- Index pages pair a lead feature slot (Claude, Cursor, DeepMind) with a 3-column card grid (OpenAI, Vercel), collapsing to one column at 390 px with zero horizontal overflow.
- Article pages use a single reading column between 605 px and 677 px (Claude 633 px, claude.dev 660 px, Anthropic 625 px, OpenAI 669 px, Cursor 645 px, DeepMind 617 px, Vercel 677 px, Cognition 605 px), body text at 15 to 18 px with 1.5 to 1.7 line-height, and figures breaking wider at 769 to 966 px.
- `anthropic.com` and `claude.com` use 20×20 single-path line icons for content type and metadata; `claude.com` pairs each post with a square hand-inked drawing and one flat colour patch.

## Candidate options

Before touching `KaichenQu/portfolio`, three parallel agents mocked three full directions (index and article pages, verified at 390, 673, 884, and 1440 px) and assembled them onto one 327 KB comparison page (`variants.html`, shared via `orca artifacts share`).

| Dimension | A: Claude Resources (picked) | B: claude.dev | C: OpenAI News |
| --- | --- | --- | --- |
| Feel | Warm editorial, drawn covers | Terminal notebook, high density | White page, sans, centred article title |
| Type | Source Serif 4 head, Instrument Sans UI/body, JetBrains Mono | IBM Plex Mono UI, Instrument Sans body | Inter throughout, JetBrains Mono |
| Palette (light / dark) | `#faf9f5` / `#141413`, near-black ink, hairline borders | Same neutrals, `#c15f3c` accent | White page, gradient covers carry the colour |
| Measure | 640 px | 660 px | 669 px |
| Index | Featured card + 3-to-1 card grid + compact archive rows | `icon · date · title · read-time` rows | Card grid of 1:1 covers |
| Art cost | One cover per post, amortized by a generator | One 16×16 pixel icon per category (cheapest) | One 1:1 gradient 3D-style cover per post |

## Decision

**Direction A won.** Long-form debugging and design cases read better in a warm editorial column with serif headlines than in a dense monospace terminal list (Option B), and the per-post art cost of A is paid once in a Python generator. Older cases and secondary sections (techniques, lessons, cheatsheets, glossary) borrow Option B's compact rows so all ~145 notes stay scannable without 145 large cards.

The owner confirmed A after seeing the comparison page, with one visual correction:

> Claude风格可以 图可以做类似的 不然太像了

The first set of drawings imitated `claude.com`'s exact ink-and-blob look too closely. `build-art` redrew all 47 covers in the site's own hand: an ink-blue pen line with hatching, an offset riso colour block in blue, teal, red, or leaf, and a mustard rubber duck hidden in every picture. `build-shell` and `build-article` then switched the Notebook tiles and article illustration tiles to tint from the new drawing palette, removing the leftover `--blog-lavender` and `--blog-peach` tokens.

## Art as code

All 47 SVGs live under `src/components/blog/art/` and come from a deterministic Python generator committed in `scripts/blog-art/` (`set.py`, `pen.py`):

```sh
uv run --no-project --python 3.14 --with numpy==2.5.5 --with shapely==2.2.0 scripts/blog-art/set.py
```

Running the generator from a clean copy reproduced all 47 SVGs byte for byte, so changing the visual style is a script edit and a diff. Together the 47 one-line SVGs weigh 138 KB and render as inline server-side SVG, so Next.js builds need no Python runtime and the browser receives no client-side art map. `pickArt(note)` in `src/lib/blog-art.ts` maps nine recent cases to subject-specific drawings and deterministically assigns `{ name, hue }` to every other note from its slug, kind, and tags so adjacent posts on the index rarely repeat.

## Module breakdown and shared contract

Three writer agents (`build-shell`, `build-article`, `build-art`) ran simultaneously in `/Users/kelsonqu/orca/workspaces/portfolio/blog-frontend-redesign` against one frozen brief (`build/BRIEF.md`). No two agents edited the same file.

1. Every blog route wraps in `.blog-root`, and all light/dark variables live in `src/components/blog/blog-theme.css`. `build-shell` wrote `blog-theme.css` first so the other two pieces had real token names immediately.
2. `build-art` created a working stub for `src/components/blog/post-art.tsx` (`PostArt({ note, size, className })` and `Drawing({ name, hue, size })`) as its first action so `build-shell` and `build-article` could import and render it while the real drawings were still being generated.
3. File ownership stayed disjoint across the three pieces:
   - Piece 1 (`build-shell`): `blog-theme.css`, `blog-layout.tsx`, `blog-index.tsx`, `blog-index-interactions.tsx`, `blog-index.css`, `note-list.tsx`, `tag-page.tsx`, `explorer.tsx`, `language-link.tsx`, `topic-filter.ts`, `sidebar-nav.tsx`, blog layout/index/tag `page.tsx`, and their tests.
   - Piece 2 (`build-article`): `note-page.tsx`, `note-body.css`, `src/app/globals.css` (sole owner, moving `#note-body` out), `mermaid.tsx`, `src/lib/devlog.ts`, `src/lib/note-icons.ts`, article `page.tsx`, `src/app/blog/[slug]/opengraph-image.tsx`, and their tests.
   - Piece 3 (`build-art`): `post-art.tsx`, `src/lib/blog-art.ts`, `src/components/blog/art/`, and `scripts/blog-art/`.

Each agent verified its own slice against one shared dev server (`http://localhost:3111`) using a [[Playwright]] screenshot script (`shoot.mjs`) at 390, 673, 884, and 1440 px in light and dark mode, plus scoped `vitest` and `npx tsc --noEmit`. The lead reserved `npm run build` and the full `npm test` run for integration.

## Independent review and baseline verification

After the three pieces merged into a green production build (`next start` on port 3112, 24/24 screenshots passing), a fresh-context reviewer read the uncommitted diff without seeing the builders' reasoning. It found zero blockers and five defects, all fixed in one rework round:

1. The top-bar "Browse notes" panel stayed open when keyboard focus left its `<nav>`. Fixed and covered with a focus test.
2. Pressing `/`, `j`, or `k` stopped working after Escape because a keyboard guard returned early whenever any `<button>` held focus. Fixed with four new keyboard tests.
3. `readableClasses` in `src/components/blog/mermaid.tsx` only renamed the first `:::root` on a line, missing `A:::root --> B:::root`. Fixed with a global match and a unit test.
4. `.scrollbar-hide` and its empty `@layer utilities` wrapper in `src/app/globals.css` had zero remaining users across the repo and were removed.
5. Only `src/app/page.tsx` still imported `SidebarNav`, so its off-home blog branch and pinned test were removed; `@tailwindcss/typography` also left `package.json` with its last user.

For [[regression]] testing, comparing the final `npm test` run against the pre-recorded `main` baseline kept pre-existing failures separate from new code ([[baseline-diff-verification-on-a-red-baseline]]):

| Run | Result | Breakdown |
| --- | --- | --- |
| `main` baseline | 5 failed, 269 passed | 3 in `scripts/publish-devlog.test.mjs` (local `commit-msg` hook) + 2 timeouts in `src/lib/devlog*.test.ts` |
| Final `npm test` | 4 failed, 360 passed (364 total) | Same 3 in `scripts/publish-devlog.test.mjs` + 1 load timeout in `src/lib/devlog.locale.test.ts` |
| Isolated rerun | 39 passed, 0 failed | `npx vitest run src/lib/devlog.locale.test.ts src/lib/devlog.test.ts` |

## Gates met on the way out

Three local guardrails fired during commit and PR creation:

- `commit_guard.py` rejected `git add -A`, so paths had to be staged by name (`git add package.json package-lock.json tailwind.config.ts src scripts/blog-art`).
- The local `commit-msg` hook rejected `Closes #32` in the commit message because issue-closing keywords belong in the PR body.
- `commit_guard.py` rejected `gh pr create` even after a before/after screenshot link (`https://share.orca.dev/a/33exINteyn_X`) was placed on line 3 of `pr.md`. Inspecting `~/.claude/scripts/commit_guard.py:38` showed a stale regex matching only `https://share\.onorca\.dev/` while `orca artifacts share` now returns `share.orca.dev`. Probing both hosts with `curl` confirmed both returned `200 text/html; charset=utf-8` for the same ID, so the PR body used `share.onorca.dev` and the stale guard pattern was reported to the owner instead of being silently edited.

## Verification and result

Commit `8215fe5` (`feat(blog): redesign the blog with a top bar, card index and drawn covers`) opened `KaichenQu/portfolio#33` (closing `#32`) and squash-merged as `714a14142e306aea4a7f37b1a6a643ac630d2c51`.

- Diff: 96 files, `+4,722 -1,004` (tests `+703 -162`, generator `+837`, 47 SVGs 138 KB, two subset share-card fonts 89 KB, product code about `+3,100 -840`).
- Build: `npm run lint` exit 0, `npx tsc --noEmit` exit 0, `npm run build` exit 0 (`/blog` 2.31 kB route JS, 109 kB first-load JS).
- Live check (`https://kelsonqu.com`): deployed after 8 polls; 24/24 screenshots across 6 paths (`/blog`, `/blog/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync`, `/blog/zh`, `/blog/zh/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci`, `/blog/tags/git`, `/`) at 390, 673, 884, and 1440 px printed `scrollWidth == clientWidth` (`ok`). All routes returned HTTP 200, the Open Graph image route returned `200 image/png`, and `/sitemap.xml` returned 200.

## Out of scope

- Deleting the old cartoon cover files under `public/blog/covers/` and `cover-art.tsx`. Keeping them leaves reverting to picture covers cheap.
- Fixing three pre-existing links inside note bodies that point to standalone `.html` files the site has never served (404 before and after).
- Editing `~/.claude/scripts/commit_guard.py` for the `share.orca.dev` host change, which belongs in dotfiles outside the site PR.

## Lessons

- ==Give reference-inspired mocks original art from round one.== Copying the reference site's exact illustration style in the first mock caused the owner to reject the art after approving the layout, costing a full redraw of 47 SVGs and a token cleanup across all three pieces.
- Measure a red baseline before editing. Capturing the five pre-existing `npm test` failures on `main` turned a 4-failure final run into clear proof of zero regressions, with no skipped or weakened assertions ([[baseline-diff-verification-on-a-red-baseline]], [[vitest-flakes-under-cpu-load]]).
- Freeze the seam before parallel edits. Putting `.blog-root`, `blog-theme.css`, and the `PostArt` stub in place before the three builders diverged prevented the cross-boundary CSS drift seen in [[2026-07-10-quiet-desk-redesign-four-parallel-agents]], while a fresh-context diff review still caught keyboard and regex bugs that each builder's local tests missed.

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
