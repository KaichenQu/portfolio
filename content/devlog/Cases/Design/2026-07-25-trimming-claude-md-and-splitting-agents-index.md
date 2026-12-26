---
type: case-design
date: 2026-07-25
tags: [design, infra, claude-code, context-engineering]
aliases: [shrink CLAUDE.md, too much context every session, dedupe instructions against system prompt, import loads whole file, context engineering cleanup]
status: solved
publish: true
---
# Trimming CLAUDE.md under the new context-engineering rules, and splitting AGENTS.md into entry point and index

## Background and constraints

I wanted to trim my CLAUDE.md after reading Anthropic's 2026-07-24 post [The new rules of context engineering for Claude 5 generation models](https://claude.com/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models), which carries one hard number: deleting more than 80% of the Claude Code system prompt for higher-tier models produced no measurable performance drop. Three of its five shifts bear directly on my local setup. They're turning rules into judgement, deleting duplication and disclosing things progressively.

In the end I didn't cut to that number. I deleted only four items that duplicated the harness (the program wrapped around the model, here Claude Code, which ships its own system prompt), and I took the part of `AGENTS.md` that only matters inside this vault out of the global import. I almost lost a workflow that was written nowhere but in `AGENTS.md`, so I moved it into `/devlog` before touching the import.

The official memory docs give a different and more concrete target:

> **Size: target under 200 lines per CLAUDE.md file.** Longer files consume more context and **reduce adherence**.

I measured what each session loads, and it was 183 lines / 11 KB. That's `~/.claude/CLAUDE.md` at 90 lines, `RTK.md` at 27 and `DevLog/AGENTS.md` at 66. The latter two arrive through `@` imports, and the docs say plainly that imported files enter the context at startup, so splitting files doesn't save any context by itself.

There were two hard constraints:

- No single file exceeds 200 lines, so nothing here was over the official limit. The blog's 80% figure is about Claude Code's own system prompt, and it doesn't transfer to a user's CLAUDE.md.
- `AGENTS.md` is a cross-tool entry point I designed on purpose, since Cursor, Codex and Copilot read that filename by convention. I couldn't dissolve it to save context.

## Options considered

### Option A: cut 80% across the board

This would have shrunk CLAUDE.md to roughly 30 lines, keeping only the purely personal parts, which are the language preference, the git format and the DevLog trigger. It saves the most, but it deletes things the docs explicitly recommend keeping. I checked before touching anything, and the eight anti-verbosity rules in Response style turned out to be exactly what Anthropic recommends as the countermeasure for Opus 5. From `prompting-claude-opus-5`:

> The effort parameter controls how much the model **thinks** rather than how much it **says**: lowering effort can reduce thinking volume without reliably shortening the visible response. To control response length, prompt for it explicitly.

With this model generation only prompting can hold down the length of a response, and `effort` won't move it, so cutting those rules would have worked against me.

### Option B: delete only what duplicates the harness

Here I'd compare CLAUDE.md line by line against the current system prompt and delete only what the built-ins already cover. It rests on evidence and causes no collateral damage, and the docs say redundant and conflicting instructions reduce adherence, so removing duplicates buys more than a smaller line count. The catch is that it saves little.

### Option C: B, plus lifting the non-global content out of the global import

On top of B, this deals with the 66 lines of `AGENTS.md`. The first 27 describe the vault (what it is, what `Agents/` is for, how to write a lesson) and are only useful while working inside the DevLog repo. The other 39 are the 8-entry lesson index, which is useful everywhere. Those 27 lines are pure noise in 95% of sessions, so moving them out is the most concrete win available. The price is changing the vault's structure, because an `@` import is all or nothing and can't pull in half a file.

## Decision

I went with option C.

I rejected A because of what's officially recommended: an 80% cut deletes things Anthropic itself tells you to keep. I only knew that because I checked. Reading `prompting-claude-opus-5` confirmed that Response style should stay, and then the Fable 5 migration guide showed that the two remaining Code style rules (no error handling for impossible scenarios, no abstractions for one-time operations) are near-verbatim restatements of the recommended prompt, so those stayed too.

In the end only four items came out of CLAUDE.md, and each has a counterpart I could point to in the harness:

| Deleted | Covered by |
|---|---|
| The 6-line "When to delegate" section added yesterday | Three synonymous statements in the harness (the Agent tool description, the session-level instructions, the Workflow tool docs) |
| `Don't add comments... to code I didn't change` | The harness built-in `Write code that reads like the surrounding code: match its comment density, naming, and idiom` — which is exactly the blog's "after" example |
| `Don't add features beyond what was asked` | The harness's entire `# Delivering work` section |
| The writing conventions in the DevLog section (emoji / timeline / Glossary) | `/devlog` lines 25, 28, and 38-41, verbatim |

One more item I rewrote and didn't delete. It used to read "never add double-check instructions", and it now reads "strip verification scaffolding when you find it". The Opus 5 guide's own wording is `**Delete** verification instructions`, so turning an instruction to delete into a new prohibition would point the wrong way.

## Module split

`AGENTS.md` splits into two files with one responsibility each:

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

- `AGENTS.md` (31 lines) keeps its whole job as the cross-tool entry point, and the Index section becomes one sentence pointing at `Agents/INDEX.md`.
- `Agents/INDEX.md` (47 lines) holds only the 8-entry lesson index. It lives in the same directory as the lesson files, with links rewritten as same-level relative paths, which Obsidian still resolves.
- The import in `~/.claude/CLAUDE.md` switches from `AGENTS.md` to `Agents/INDEX.md`.
- `/devlog` gains a step 7 that takes over the Agents/ workflow from the old `AGENTS.md`.

Always-resident content drops from 183 lines to 150.

## Data flow

The interesting part is the hop I almost missed. My plan was to drop `AGENTS.md` from the global import directly, but I glanced through `/devlog` first and saw that its steps 1 through 7 never mention `Agents/` at all. The workflow of distilling an English lesson after writing a case existed only at `AGENTS.md:22-26`.

Following the plan wouldn't have produced any error. `Agents/` would just never have grown another file, and that might not have surfaced for weeks.

So I swapped the order, moving the workflow into `/devlog` as step 7 first and changing the import afterwards. It reads better in its new home anyway, because it describes what happens after `/devlog` finishes and never belonged in an always-resident file. The memory docs say exactly this:

> If an entry is a **multi-step procedure** or only matters for one part of the codebase, move it to a **skill** or a path-scoped rule instead.

A completeness check afterwards showed all 8/8 links reachable and no orphaned lessons:

```bash
for f in Agents/*.md; do b=$(basename "$f"); [ "$b" = "INDEX.md" ] && continue
  grep -q "($b)" Agents/INDEX.md || echo "  ORPHAN $b"; done
```

## Not done (YAGNI)

I didn't compress the lesson summaries. Three to five lines each looks long, but they're preventive triggers, and by reading one you've already got the lesson without opening the file. Squeezed down to a bare title ("grep anchor vs ls trailing slash"), it would lose that, since you'd never realise the file was worth opening. Forty-seven dense lines of mistakes I made myself are a good use of context, and 27 lines about what this vault is aren't.

I didn't create a `DevLog/CLAUDE.md` either. The official pattern is a file containing nothing but `@AGENTS.md`, so that it loads automatically inside the vault. But most `/devlog` calls happen in sessions rooted in other projects, where that file never loads, so it would be decoration.

I also left out `~/.claude/rules/` with `paths` frontmatter. Only 5 of the 8 lessons can be scoped by path (chezmoi / hooks / shell / React / CSS), and the other 3 (`git add` pathspec, grep anchors, MCP config location) are triggered by topic, which path scoping doesn't fit. Bringing in a symlink-plus-frontmatter mechanism to save a few hundred tokens doesn't pay.

## Lessons and tricks

Before I move any structure, I'll grep for a second copy of whatever I'm moving, because something that exists in only one place disappears silently when it's relocated wrongly. I made three of these four deletions only after finding a verbatim copy in the harness or a skill. The Agents/ workflow was the sole copy, and one extra `Read` before touching anything is what saved it. The lesson is in [[trimming-config-files-needs-a-sole-copy-check]].

I'll check what an official number is measuring before I apply it. "Delete 80%" is about Claude Code's own system prompt and "under 200 lines" is about a user's CLAUDE.md, and applying one to the other leads to bad deletions. So I read docs together with their publication date and what they're measuring.

Removing duplicates does more than save tokens, because the official claim is that redundant and conflicting instructions reduce adherence, so three versions of "don't dispatch subagents carelessly" don't make the model any more obedient. They only dilute the signal.

## Related
- [[2026-07-25-subagents-disabled-by-stale-subscription-cache]]
- [[trimming-config-files-needs-a-sole-copy-check]]
- [[2026-07-07-unifying-dual-account-claude-config]]
- [[yagni-and-designing-for-present-requirements]]
- [[drawing-module-boundaries]]
