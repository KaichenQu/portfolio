---
type: case-design
date: 2026-12-25
tags: [design, frontend, react, nextjs, css, multi-agent]
aliases: [blog redesign with parallel agents, copying AI company blog layouts, SVG cover art from Python script, split files so agents never conflict, replacing the sidebar file explorer]
status: solved
publish: true
---
# Blog front-end redesign built by three parallel agents on one contract

My blog was rebuilt twice in one day. In the morning it went from a left-sidebar file explorer to an editorial top-bar layout with cards, and by the afternoon I'd looked at the live art and still didn't like it, so the covers and the content layout were redone. Both rounds worked the same way: freeze a contract on who owns which file, let several agents write in parallel in one [[worktree]], then hand the result to agents that hadn't seen it being built, to review the diff and the pages.

The first round had three writers and zero conflicts, and an independent review caught five defects. I'd written down the tests already failing on `main` before starting, so the final run proved zero regressions without skipping or loosening a single test. Most of the second round went into the art, where 12 covers were redrawn along the way.

![Three parallel writer agents built the blog redesign in one worktree against a shared contract with disjoint file ownership, converging into one integrated build, independent review, and 24-shot live check.](../../Diagrams/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.contract-split.svg)

## Constraints

- The home page and project pages must not change.
- No new runtime dependency, only the installed packages and static SVG.
- Everything keeps working: every note reachable from the index, search, `?topic=`, the keyboard shortcuts, tag pages and the language switch.
- Untouched `main` already had 5 failing tests, 3 blocked by a local `commit-msg` hook and 2 timing out under load.

## Options

Before any code, a research agent loaded nine US AI company blogs in a real browser. All but one use a top bar, most indexes are a featured slot plus three columns of cards that collapse to one column on a phone, and the article column is between 605 and 677 px wide.

Then three agents each mocked up a full direction, index and article page, and the three went on one page for me to pick from.

| Dimension | A: Claude Resources (picked) | B: claude.dev | C: OpenAI News |
| --- | --- | --- | --- |
| Feel | Warm editorial, drawn covers | Terminal notebook, high density | White page, sans, centred article title |
| Index | Featured card + 3-to-1 card grid + compact archive rows | `icon · date · title · read-time` rows | Card grid of 1:1 covers |
| Art cost | One cover per post, amortized by a generator | One 16×16 pixel icon per category (cheapest) | One 1:1 gradient 3D-style cover per post |

I picked A. Long debugging and design cases read better in a warm editorial column with serif headlines than in a dense monospace list, and older cases and the secondary sections borrow B's compact rows, so about 145 notes stay scannable without 145 large cards. I changed the art direction at the same time:

> Claude风格可以 图可以做类似的 不然太像了

The first drawings copied `claude.com`'s ink-and-blob look too closely, so all 47 covers were redrawn in the site's own hand.

## Contract and parallel work

Three writer agents edited one worktree at the same time and no two of them touched the same file. That rested on three points frozen before they started.

1. Every blog route sits inside `.blog-root`, and the light and dark tokens live in `blog-theme.css`. The agent that owned the shell wrote that file first, so the other two could use real token names straight away.
2. The agent that owned the art started with an importable `PostArt` stub, so the other two could integrate without waiting for 47 drawings.
3. File ownership didn't overlap: shell and index, article page, and art each went to one agent.

Each agent ran only its own tests and screenshot checks, and the full build and the full test suite were left to the lead.

## Review and verification

Once the three pieces were together, a fresh-context review agent read the uncommitted diff without seeing any of the builders' reasoning. It reported no blocker and five real defects, all fixed in one round. Two of them had slipped past each builder's own tests: `/`, `j` and `k` stopped working after Escape, and a regex changed only the first match on a line, so a line with two missed one.

For [[regression]] testing, the final run was compared item by item with the `main` baseline ([[baseline-diff-verification-on-a-red-baseline]]):

| Run | Result | Detail |
| --- | --- | --- |
| `main` baseline | 5 failed, 269 passed | 3 from the local `commit-msg` hook + 2 timeouts |
| Final `npm test` | 4 failed, 360 passed (364 total) | The same 3 + 1 load timeout |
| The two timeout files rerun alone | 39 passed, 0 failed | |

The first round landed as `KaichenQu/portfolio#33`, 96 files, `+4,722 -1,004`, `/blog` first-load JS 109 kB. After deploy, 24 screenshots of 6 paths at 390, 673, 884 and 1440 px showed no horizontal overflow.

## Second round

A few hours after it went live I opened the blog and rejected the art, and asked for the content to be looked at too:

> 内容也看看 图重做 做的好看点 多用icon 或者生成图

The art ended up on two routes at once: flat colour-block SVG covers written as code for the 32 cases and 5 topic maps, and icons from the installed `lucide-react` for every other note. Generated raster images were deferred because the writing seat had no image tool. Each cover is 3 to 9 flat pieces, coloured only through 5 CSS variables, with exactly one clay piece marking the fault, the choice or the hub. Five agents worked in parallel on the same no-overlap rule, three drawing covers, one on slots and icons, one on the content renderer. Every content change happens at render time, and the notes' Markdown wasn't touched.

There were four review rounds. First an independent diff review, no blocker and six fixes, then look reviews on the running pages, whose two rework rounds redrew 12 covers. The problems were of three kinds: the banner and the near-square featured slot cropped covers badly, a few covers were misread (a body, a fast-food sign, a radiation sign), and Chinese titles broke inside words. The line breaks were finally fixed with `Intl.Segmenter` and a `<wbr>` between phrases, because CSS `word-break: auto-phrase` does nothing for Chinese in Chromium.

The second round landed as `KaichenQu/portfolio#35`, 118 files, `+2,480 -1,651`. `npm test` had 398 passing and 3 failing, the same 3 that fail on `main`. The old cartoon covers weren't deleted and stay as the raster fallback, and architecture diagrams wider than a 390 px screen weren't redrawn, so they still scroll inside their box.

## Lessons

The first mock copied the reference site's illustration style exactly, and I approved the layout but rejected the art, which cost a full redraw of 47 SVGs. Next time a mock follows another site, it gets its own art from the first round.

The art review said no note used the raster cover field when 25 of 32 cases did, and only checking the tree turned a planned deletion into a fallback rule. So a review's "nothing uses this" needs checking against the directory before it goes into a plan.

Accepting the covers from a 3:2 contact sheet missed the crops in the 2:1 banner and the featured slot, which cost two extra redraw rounds. Next time I'd review covers inside every real cropped slot ([[review-delegated-visual-work-by-opening-the-screenshots]]).

Because the five failures on `main` were written down before editing, a final run with 4 failures was clear proof of zero regressions, with no skipped or weakened assertions, and I'd measure that baseline first again.

`.blog-root`, `blog-theme.css` and the `PostArt` stub were in place before the three builders went their separate ways, and there was none of the cross-boundary CSS drift seen in [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]. It still took a fresh-context diff review to catch the keyboard and regex bugs that each builder's local tests had missed.

## Related

- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]
- [[drawing-module-boundaries]]
- [[baseline-diff-verification-on-a-red-baseline]]
- [[vitest-flakes-under-cpu-load]]
- [[review-delegated-visual-work-by-opening-the-screenshots]]
