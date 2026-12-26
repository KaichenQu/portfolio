---
type: case-design
date: 2026-12-25
tags: [design, frontend, react, nextjs, css, multi-agent]
aliases: [blog redesign with parallel agents, copying AI company blog layouts, SVG cover art from Python script, split files so agents never conflict, replacing the sidebar file explorer]
status: solved
publish: true
---
# Blog front-end redesign built by three parallel agents on one contract

My blog's front end was rebuilt twice in one day, each time by several AI agents writing code at once. When several agents change the same code they can end up editing each other's files, and their styles drift apart until the pieces don't fit. That had happened before, when four agents reworked the interface of another project.

This time the method had three parts: every file belongs to one agent, anything all three need is built first, and the finished work goes to an agent that didn't watch it being made. In the first round three agents worked in parallel without a single conflict, the review caught five defects, and the tests showed nothing that worked before was broken. The second round happened because I didn't like the art once it was live, so the covers and the content layout were redone.

![Three agents each own their files and share one agreement made beforehand, then everything comes together for the build, the review and the live check.](../../Diagrams/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.contract-split.svg)

## Method

1. Every file belongs to one agent. The shell and the index went to one, the article page to another, the art to a third, and nobody touched anyone else's files.
2. Anything all three need is built first. The colours live in one stylesheet, and the agent that owned the shell wrote it before anything else. The agent that owned the art started by handing over a working empty component, and drew the pictures afterwards. So the other two never waited, and used the real names from the start.
3. Nobody reviews their own work. Once the three pieces were together, a freshly started agent read the changes. It saw only the code, and nothing of what the writers had been thinking.

Each agent ran only its own tests and screenshot checks. The build of the whole site and the full test suite were left to the lead agent that put the pieces together.

The scope was fixed beforehand: the home page and the project pages must not change, no new dependency, and search, keyboard shortcuts, tag pages and the language switch all keep working.

## Result

| | First round | Second round |
| --- | --- | --- |
| Agents writing at once | 3 | 5 |
| Files changed | 96 | 118 |
| Lines added / removed | 4,722 / 1,004 | 2,480 / 1,651 |
| Problems the independent review caught | 5 | 6 |
| Tests | 360 passed, 4 failed | 398 passed, 3 failed |

The failures left in both rounds were all failing on the main branch already.

Of the five defects in the first round's review, two had slipped past every agent's own tests. After pressing Esc, the keyboard shortcuts stopped working. And one replacement changed only the first match on a line, so a line with two missed one.

This is how "nothing broke" was shown. Before the work started, the main branch already had 5 failing tests that had nothing to do with the redesign: 3 were blocked by a local commit hook, and 2 timed out when the machine was busy. I wrote those 5 down first. The run after the work had 4 failures, all among those 5. The two files with the timeouts, run again on their own, passed all 39 tests. So without skipping or loosening a single test, the run showed the redesign hadn't broken anything.

After it went live, 24 screenshots of 6 pages at 4 screen widths showed no sideways overflow.

## Choice of design

Before any code, I looked at how others do it. One agent opened the blogs of nine US AI companies in a real browser: all but one use a top bar, and the article column is between 605 and 677 px wide on every one.

Then three agents each built a full mock, and the three went on one page for me to pick from.

| | A (picked) | B | C |
| --- | --- | --- | --- |
| Modelled on | Claude Resources | claude.dev | OpenAI News |
| Feel | Warm editorial, drawn covers | Terminal notebook, high density | White page, sans, centred article title |
| Index | Featured card, card grid, compact archive rows | Icon, date, title and reading time on one row | Card grid of square covers |
| Art cost | One cover per post, amortized by a generator | One small icon per category, the cheapest | One gradient 3D-style cover per post |

I picked A. Long debugging and design cases read better on a warm page with serif headlines than in a monospace list. Older cases and sections such as techniques and lessons borrow B's compact rows, so about 145 notes don't turn into 145 large cards.

I changed the art direction on the spot. The layout could look like Claude's, but the first drawings, ink lines with a colour block, were too close to claude.com, so all 47 covers were redrawn in the blog's own style.

## Second round

A few hours after it went live I opened the blog, still didn't like the art, and asked for it to be redone, with the content layout looked at again too.

This time the art dropped the line drawings for flat colour-block covers written as code. Each cover has 3 to 9 pieces of colour, and exactly one of them is clay, marking where the note's fault was, where the decision was made, or the part everything hangs on. The 32 cases and 5 topic maps got these covers, and every other note got a ready-made icon. Generated images were put off, because the seat writing the code had no image tool at the time.

The work was split the old way, five agents at once on files that didn't overlap: three drawing covers, one on icons, one on how the content is displayed. Every content change is in the display layer, and not a word of the notes themselves changed.

Most of the time went into acceptance, four review rounds in all. The first read the code and led to six fixes. The later ones looked at the real pages, and their two rounds of rework redrew 12 covers. What they found was mainly of three kinds:

- Cropping. Inside the banner and the near-square featured slot, the subject of a cover was cut off.
- Misreading. A few covers looked like something else: a body, a fast-food sign, a radiation sign.
- Line breaks. Chinese titles broke in the middle of a word.

The line breaks were finally fixed with the browser's own word segmenter, breaking between phrases, because the CSS property meant for this does nothing for Chinese in Chromium.

Two things were left as they were. The old cartoon covers weren't deleted and stay as a fallback. Architecture diagrams wider than a phone screen weren't redrawn, and still scroll sideways inside their box.

## Lessons

A mock modelled on someone else's site needs its own art from the first version. This time the first version copied the reference site's drawing style, and I approved the layout and rejected the art, which cost a whole extra round of 47 covers.

When a review says "nothing uses this", check before believing it. The art review said no note used the old cover image field, when 25 of the 32 cases did, and only checking the directory turned the planned deletion into a fallback.

Covers have to be accepted in the places they really appear. This time they were accepted from one overview sheet, which missed the crops in the banner and the featured slot and cost two more rounds of rework.

Run the tests before starting and write down what already fails. That record is what let a final run with 4 failures show nothing was broken, and I'd measure it first again.

Before several agents work in parallel, settle what they share. With that settled first, three agents changed things at once and the styles didn't drift apart this time. Even so, each agent's own tests missed the shortcut bug and the replacement bug, and it took an agent that hadn't watched the work to catch them.

## References

- First round: `KaichenQu/portfolio#33`, with 109 kB of first-load script on the blog index
- Second round: `KaichenQu/portfolio#35`
- The shared agreement: every blog page sits inside `.blog-root`, the colours are in `blog-theme.css`, and the art component is `PostArt`
- Chinese title breaks: `Intl.Segmenter` with `<wbr>`; `word-break: auto-phrase` does nothing for Chinese in Chromium

## Related

- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]
- [[drawing-module-boundaries]]
- [[baseline-diff-verification-on-a-red-baseline]]
- [[vitest-flakes-under-cpu-load]]
- [[review-delegated-visual-work-by-opening-the-screenshots]]
- [[worktree]] · [[regression]]
