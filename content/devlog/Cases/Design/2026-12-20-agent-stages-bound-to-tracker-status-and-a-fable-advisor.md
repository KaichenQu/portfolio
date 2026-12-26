---
type: case-design
date: 2026-12-20
tags: [design, multi-agent, claude-code, context-engineering, hooks, dotfiles, chezmoi]
aliases: [cut agent token cost, cheaper model asks Fable for help, splitting delegation rules by step, one session per Multica issue, picking controller model by issue size]
status: solved
publish: true
---
# Binding coding-agent stages to tracker status and a Fable advisor

My coding agents work under one global set of rules, and on 2026-12-20 I had those rules restructured to spend fewer tokens without lowering the quality of the work. Two things were wasteful. Every controller my bot started, meaning the main session that owns one issue, ran from start to finish on Fable, the model with the scarcest quota. And any step that touched the rules for handing out work loaded all of them, a file of 42,847 bytes.

Each issue still gets one session, but its status on my issue tracker now says which step it's in, and each step reads only its own rule file. Small and medium issues run on Sonnet or Opus and ask Fable only at a decision or when they're stuck, while large ones keep Fable. The saving is what I expect from file sizes and model prices, and it isn't measured yet. Before the change was merged, a review caught one problem with the rollout order and six defects, and all of them were fixed.

![One issue stays in one session through five tracker statuses, each step reads only its own rules, small fixes skip research, and controllers that don't run on Fable can put a question to it.](../../Diagrams/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor.stage-flow.svg)

## Method

1. The tracker status marks the step and starts nothing.
2. The bot sizes each issue from its text, and the size picks the model.
3. Research ends in a conclusion of at most two pages that quotes its evidence. Whoever decides from it checks two or three of the citations first, because a strong model that only gets a summary ends up reasoning about files it hasn't read.
4. A question to Fable goes through a read-only advisor, a subagent that sees none of the caller's conversation. So it has to carry three labelled parts: the question, the files and the evidence as verbatim lines. A guard script that checks tool calls before they run rejects a question with a part missing. A session that asks more than three times really had a large issue all along, so the guard starts reminding it at the fourth.

| Step | Status | Who |
| --- | --- | --- |
| Size and launch | `todo` | The bot that starts controllers |
| Research | `research` | A Sonnet reader |
| Build | `in_progress` | One writer per change |
| Review | `in_review` | Another seat with a fresh context |
| Merge and cleanup | `done` | The session, then the bot |

| Size | Scope | Controller | Research |
| --- | --- | --- | --- |
| Small | A small fix or docs only | Sonnet | Skipped |
| Medium | One pull request in one repo, up to about 400 changed lines; the default when unknown | Opus | Runs |
| Large | More than one pull request or repo, a contract, migration, data-model or architecture decision, or three or more parallel workers | Fable while quota has room, else Opus | Runs |

The new research status was tried on a live issue that had 4 recorded agent runs. It was moved there and back with the option that changes a status without starting an agent, and the count was still 4 about 7.5 minutes later, so a change made that way starts nothing.

## Result

| What is loaded | Before | After |
| --- | --- | --- |
| In every session | 24,207 B | 25,477 B |
| At a step that needs the rules for handing out work | 42,847 B | A 2,580 B index plus that step's file, 2,300 B to 15,547 B |

The part that is always loaded grew by 1,270 bytes because of the table of steps. In return, a step that only needs research or cleanup reads under 5.3 KB where it used to read 42.8 KB.

## Options

| | One agent per status | Claude Code's built-in advisor | One session with a guarded advisor (picked) |
| --- | --- | --- | --- |
| How | A planner, a builder and a reviewer, each started by its status | The controller runs on Sonnet or Opus, and the built-in command escalates hard turns | The controller sets the statuses itself and asks a read-only Fable subagent |
| For | Prompts stay separate, and there's no long-lived session to look after | No custom subagent or hook code | Context is kept, steps show on the board, and the advisor uses Fable only on explicit questions backed by evidence |
| Against | Every handoff drops context, and a fresh subagent's first request averages about 67k tokens, paid three or four times per issue | Deprecated and due to turn off on 2027-01-05 for subscriptions; rereads the whole conversation uncached on each call, with no cap | A size check, a new status, and a guard that has to stay in step with the bot's own instructions |

I went with the third. The outside evidence for the advisor idea is an Anthropic post that measured Sonnet with an Opus advisor at 2.7 points more on SWE-bench Multilingual for 11.9% less cost. The web check found no measured comparison of staged and unstaged agent work, so that part of the saving rests on the smaller files and the price gap between the models.

There's no trial period. I chose to ship the rules directly and judge them on my next few issues.

## Review findings

An Opus subagent read the first four of the seven commits in two rounds. Everything it found had been introduced by this change. Six of the findings:

1. The guard shipped before the procedure that satisfies it. It began to refuse any Fable launch without a fresh size check, while the bot's launch instructions live outside the repository, in files the worker couldn't edit. The bot got replacement text to apply before its next launch, and the refusal now names the command to run.
2. The sizing command saved its result before printing it. Inside the command sandbox that folder isn't writable, so the command crashed and printed nothing, even for a small issue. Now it prints first.
3. One approval for Fable allowed any number of launches for 15 minutes. Now it's used up by the first one.
4. A rule allowed something the guard forbids. Every controller was told it could start an Opus subagent, but a subagent can't run on a higher tier than its parent, so a Sonnet controller would be refused. The line did no harm while every controller ran on Fable.
5. The size table claimed to cover controllers that a lead session starts, though only the bot may launch Fable. For a large piece those now run on Opus.
6. A follow-up message to a finished advisor gets around both the three-part check and the counter, because the guard watches only new launches. This stays a documented limit, and a follow-up has to be a new question.

The second round also checked the replacement text against the bot's real files. Pasted literally, some of it would have garbled the lines, and two leftovers of the old rules were still in place. All of it was fixed before the merge.

## Lessons

When a guard goes by model tier, changing who runs on which model also changes which old rules are still legal. Next time I move a session to another tier, I'll reread every rule against the guard, and I'll ship a new guard requirement together with the callers that have to meet it.

A command that prints a decision and also saves state should print first. A caller in a sandbox may only need the printed answer, and the place where the state goes may be read-only. Here the wrong order meant that even small issues got no answer.

## References

- The seven commits: https://github.com/KaichenQu/dotfiles/compare/691f03c...327fa84
- The advisor measurement (2026-04-09): https://claude.com/blog/the-advisor-strategy
- The built-in advisor's deprecation (read 2026-12-20): https://code.claude.com/docs/en/advisor.md
- The split rules: `delegation-details/SKILL.md`; the table of steps is in `rules/delegation.md`
- The sizing command: `seats.py controller --size`; the guard: `delegate_guard.py`; the advisor: `~/.claude/agents/advisor.md`
- Changing a status without starting an agent: `multica issue status <id> research --no-start`

## Related

- [[2026-07-25-trimming-claude-md-and-splitting-agents-index]]
- [[rule-and-guard-changes-recheck-callers]]
- [[print-result-before-writing-sandboxed-state]]
- [[widening-a-hook-matcher-revisits-every-rule]]
- [[verify-hooks-fire-before-trusting-them]]
- [[npm-ci-eperm-inside-the-command-sandbox]]
- [[triage-review-findings-then-recheck-a-closed-list]]
- [[drawing-module-boundaries]]
- [[yagni-and-designing-for-present-requirements]]
- [[PR]] · [[chezmoi]] · [[worktree]]
