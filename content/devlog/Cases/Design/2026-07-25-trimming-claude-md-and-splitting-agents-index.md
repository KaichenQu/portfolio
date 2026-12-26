---
type: case-design
date: 2026-07-25
tags: [design, infra, claude-code, context-engineering]
aliases: [shrink CLAUDE.md, too much context every session, dedupe instructions against system prompt, import loads whole file, context engineering cleanup]
status: solved
publish: true
---
# Trimming CLAUDE.md under the new context-engineering rules, and splitting AGENTS.md into entry point and index

Claude Code loads an instruction file, CLAUDE.md, at the start of every session, and everything in it takes up room in the model's context. I wanted to trim mine after reading Anthropic's post of 2026-07-24, [The new rules of context engineering for Claude 5 generation models](https://claude.com/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models). It says that deleting more than 80% of Claude Code's own system prompt for higher-tier models produced no measurable drop in performance.

I didn't cut to that number, because it measures Claude Code's prompt and not a user's file. I deleted only four items that repeated what Claude Code already tells the model, and took a guide that only matters inside this notebook out of what every session loads. That brought the total from 183 lines to 150. On the way I almost lost a workflow that was written down in only one place, so it had to be moved somewhere safe before anything else changed.

## Starting point

I measured what each session loaded, and it was 11 KB:

| File | Lines |
| --- | --- |
| My CLAUDE.md | 90 |
| RTK.md, imported by CLAUDE.md | 27 |
| This notebook's AGENTS.md, imported by CLAUDE.md | 66 |
| Total | 183 |

Splitting files saves nothing by itself, because the official docs say imported files enter the context at startup too.

Two things limited what I could do. No file was over the official target of 200 lines per CLAUDE.md, so nothing here was too long by that measure. And AGENTS.md is an entry point I put there on purpose, since Cursor, Codex and Copilot read that filename by convention, so I couldn't dissolve it to save context.

## Options

| | What it does | Gain | Cost |
| --- | --- | --- | --- |
| A | Cut 80% across the board, down to roughly 30 lines | Saves the most | Deletes things the docs recommend keeping |
| B | Delete only what Claude Code's own prompt already covers | Rests on evidence, no collateral damage | Saves little |
| C (picked) | B, and also move what isn't global out of the global import | Removes 27 lines that are noise in 95% of sessions | Changes the notebook's structure |

I rejected A because I checked before touching anything. My eight rules against long-winded answers turned out to be what Anthropic recommends for Opus 5: its prompting guide says that lowering the effort setting reduces how much the model thinks, but doesn't reliably shorten what it says, so length has to be asked for in the prompt. Cutting those rules would have worked against me. Two of my code style rules, no error handling for impossible cases and no abstractions for one-time operations, nearly match the prompt recommended in the Fable 5 migration guide word for word, so they stayed too.

B is worth more than its line count, because the docs say redundant and conflicting instructions make the model follow instructions less well.

C also deals with the 66 lines of AGENTS.md. The first 27 describe the notebook and are only useful while working inside it. The other 39 are an index of 8 lessons from past mistakes, which is useful everywhere. An import can't pull in half a file, so getting rid of the 27 meant splitting it.

## Result

Four items came out of CLAUDE.md, and each has a counterpart I could point to:

| Deleted | Already covered by |
| --- | --- |
| A 6-line section on when to delegate, added the day before | Three statements in Claude Code with the same meaning |
| `Don't add comments... to code I didn't change` | A built-in rule to match the comment density of the surrounding code |
| `Don't add features beyond what was asked` | A whole built-in section on delivering work |
| Writing conventions for this notebook | The command that writes its notes, verbatim |

A fifth item was rewritten and kept. It used to say never to add instructions to double-check, and now it says to strip such instructions when they turn up. The Opus 5 guide says to delete them, so a new prohibition would have pointed the wrong way.

AGENTS.md became two files. The guide keeps the old name and its job as the entry point for other tools, and the index of lessons moved next to the lessons themselves. Of the two, only the index is loaded in every session now.

```mermaid
flowchart LR
    subgraph before["Before"]
        A1["AGENTS.md, 66 lines<br/>vault guide + index"] -->|@import, always resident| A2[every session]
    end
    subgraph after["After"]
        B1["AGENTS.md, 31 lines<br/>vault guide only<br/>cross-tool entry point unchanged"] -.on demand.-> B3[humans / other AI tools]
        B2["Agents/INDEX.md, 47 lines<br/>8 lessons only"] -->|@import, always resident| B4[every session]
        B1 -->|link| B2
    end
```

## The workflow with one copy

My plan was to drop AGENTS.md from the import directly. But I glanced through the command that writes notes first, and saw that none of its steps mention the lessons folder. The workflow of distilling a lesson after writing a case existed only in AGENTS.md, in the part about to stop loading.

Following the plan wouldn't have produced any error. The folder would just never have grown another file, and that might not have surfaced for weeks.

So I swapped the order. The workflow went into the command as its step 7 first, and the import changed afterwards. It belongs there anyway, because it describes what happens after a note is written, and the docs say to move a multi-step procedure into a skill. A check afterwards showed all 8 lessons still reachable from the index.

## Left alone

- The lesson summaries, at three to five lines each. Reading one already gives you the lesson without opening the file, and a bare title wouldn't tell you the file was worth opening.
- A separate CLAUDE.md inside the notebook. Most notes are written from sessions in other projects, where it would never load.
- Rules that load by file path. Only 5 of the 8 lessons can be tied to a path, and the other 3 are triggered by topic, so a new mechanism to save a few hundred tokens doesn't pay.

## Lessons

Before moving any structure, search for a second copy of what you're moving. Something that exists in only one place disappears silently when it's moved wrongly. I made three of these four deletions only after finding a verbatim copy elsewhere. The lessons workflow was the sole copy, and one extra read before touching anything is what saved it. The rule is in [[trimming-config-files-needs-a-sole-copy-check]].

Check what an official number measures before applying it. The 80% is about Claude Code's own system prompt and the 200 lines are about a user's CLAUDE.md, and applying one to the other leads to bad deletions. So I read docs together with their publication date and what they're measuring.

Delete repeated instructions, because that saves tokens and the model also follows instructions better. Writing "don't dispatch subagents carelessly" three different ways doesn't make the model any more obedient, and it makes the other instructions easier to miss.

## References

- Prompting guide for Opus 5: `prompting-claude-opus-5`
- The files: `~/.claude/CLAUDE.md`, `RTK.md`, `AGENTS.md` (31 lines after the split), `Agents/INDEX.md` (47 lines)
- The command that writes notes: `/devlog`
- Options left alone: `DevLog/CLAUDE.md` holding only `@AGENTS.md`, and `~/.claude/rules/` with `paths` frontmatter

## Related

- [[2026-07-25-subagents-disabled-by-stale-subscription-cache]]
- [[trimming-config-files-needs-a-sole-copy-check]]
- [[2026-07-07-unifying-dual-account-claude-config]]
- [[yagni-and-designing-for-present-requirements]]
- [[drawing-module-boundaries]]
