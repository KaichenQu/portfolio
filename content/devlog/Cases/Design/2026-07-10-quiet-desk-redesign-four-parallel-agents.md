---
type: case-design
date: 2026-07-10
tags: [design, frontend, react, css, multi-agent]
aliases: [parallel subagents redesign UI, split work by file ownership, trading app restyle, dark mode chart not updating, shared css class conflict]
status: solved
publish: true
---
# PriceAction-AB "Quiet Desk" site-wide redesign: four parallel agents and where it broke

I wanted a full visual redesign of PriceAction-AB, a trading workstation that runs as a single-page app on React and plain CSS. It has a lot of panels, and doing them one after another would have stretched the timeline badly, so four AI agents worked in parallel, each with its own set of files. Before they started, the coordinating agent fixed the colours, base styles and fonts, and wrote one spec that all four had to read.

There were two rounds of rework, and the type check, the build and all 7 end-to-end tests passed. But the split by files caused a problem too. One agent deleted some shared styles from its own file as dead code without searching the whole repo, while another agent's component still used them, and the heatmap's mode switcher lost all its styling. The coordinator fixed it by moving those styles into the file every panel shares.

## Method

1. The foundation is frozen first. The coordinator rewrote the colours for both themes, the base styles and the font loading, then wrote the design spec, and only after that sent the four agents off. Without it each agent would have used the colours in its own way and the visuals couldn't converge.
2. Every file belongs to one agent, and the four sets don't overlap.
3. Every agent checks its own work. It takes screenshots in the light and dark themes at desktop and phone size, runs the type check, and looks at the result before reporting done.
4. The coordinator compares all the screenshots side by side. When something's wrong it goes back to the same agent, which still has its own context, so no fresh one gets started.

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

The spec is a design language called "Quiet Desk": white cards with soft shadows on a neutral background, one charcoal button for the main action, one font for text and another for every number. Purple is kept for the AI mentor's voice and never used for anything else. The existing structure stayed, with no Tailwind and one stylesheet per panel, since this is a dense trading desk and not a marketing page.

## Options

| | One agent, panels in sequence | Four agents, split by files (chosen) |
| --- | --- | --- |
| Good | No conflicts, no split to design | 4x parallelism, and each group has one responsibility, so review is easy |
| Bad | Many panels one after another take far too long, and the coordinator turns into one large agent | It settles who writes which file, but not who uses whose styles |

I went with four agents, and the self-checks and the central review were there to hold down the cost of the split. The weak spot in the last cell later turned into a real bug.

## The deleted styles

The heatmap's mode switcher rendered as unstyled squares welded together. The agent working on the live workstation had removed a model switcher there, and deleted the button-group styles from its own stylesheet as dead code. The heatmap, which belonged to another agent, still used the same styles. Its own stylesheet only held small overrides, so once the base rules were gone the overrides had nothing to attach to.

The agent had called it dead code after searching only the files it owned. A split by files settles who writes which file but never who uses whose styles, so nobody was watching something shared across the boundary. The coordinator moved the base rules into the stylesheet every panel shares, and the heatmap kept only its overrides.

## Other bugs

| Symptom | Cause | Fix |
| --- | --- | --- |
| The chart stayed light after switching to the dark theme | React runs a child's effects before its parent's, so the chart read the theme before the parent had changed it | The chart sets the theme itself before reading the colours |
| A sector with one stock filled the whole row of the heatmap | The tile could grow and had no maximum width | A maximum width, with the spare space shared out by percentage change, later replaced by a new layout |
| Thin lines showed through the chart's "no data" card | The chart library draws on its own stacked canvases, which landed above the card | The card got a stacking order and a background |
| Adding a recommended symbol gave `NASDAQ:NASDAQ:AAPL` | Some symbols already carry the exchange, and the prefix was added every time | The prefix is added only when there isn't one |
| A time label sat 1px above its band | It was positioned 2px too high | Its offset changed from -1px to 1px |

## Lessons

Search the whole repo before deleting anything as dead code. This time only the files that agent owned were searched. When agents split work by files, anything reused across panels goes into the shared layer from the start, so it can't sit in one agent's file looking dead. I've distilled this into [[multi-agent-dead-code-deletion-needs-repo-wide-grep]]. It's only a convention so far, and no tooling enforces it.

Freeze the foundation before sending any agent off, and write it down as one spec they all read, or parallel edits will drift apart in the details.

An agent's self-check has to cover what actually varies. Here it covered two themes, two screen sizes and type checking, but not styles used across files, which is exactly where the bug was.

Libraries that draw on a canvas don't understand CSS variables, so the colours have to be read in JavaScript and passed in by hand. They also manage several stacked canvases, which produces layering surprises. The dark-theme bug and the thin lines are both of that kind.

I didn't bring in an automated visual regression tool. With four agents and two rework rounds, comparing screenshots by hand is cheap enough that tooling wouldn't pay for itself.

## References

- Shared layer: `tokens.css` for the colours, `base.css` for the base styles, and the spec `docs/design/quiet-desk-brief.md`
- Deleted classes: `.seg-ctrl` and `.seg-btn`, removed from `live.css`, still used by `SectorHeatmap.tsx`
- Dark-theme fix: `readPalette()` in `web/src/components/Chart.tsx`
- Chart library: `lightweight-charts`
- Two of the 7 end-to-end assertions were rewritten, because they tested features deliberately removed in this pass
- The diagram with pan, zoom and export: [2026-07-10-quiet-desk-redesign-four-parallel-agents.html](2026-07-10-quiet-desk-redesign-four-parallel-agents.html)

## Related

- [[multi-agent-dead-code-deletion-needs-repo-wide-grep]]
- [[SPA]]
- [[TTL]]
- [[e2e]]
- [[LLM]]
