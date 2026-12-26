---
type: case-design
date: 2026-12-20
tags: [design, multi-agent, claude-code, context-engineering, hooks, dotfiles, chezmoi]
aliases: [cut agent token cost, cheaper model asks Fable for help, splitting delegation rules by step, one session per Multica issue, picking controller model by issue size]
status: solved
publish: true
---
# Binding coding-agent stages to tracker status and a Fable advisor

On 2026-12-20 I had the global agent rules in my [[chezmoi]] dotfiles repository restructured to cut token spend without lowering output quality. The waste was that every controller the bot started (the main session that owns one issue) ran Fable, the scarcest quota tier, from start to finish, and any step that touched the delegation rules loaded a whole 42,847 B skill file. Now each issue still gets one controller session, and the status on my self-hosted Multica tracker says which step it's in and which rule file to read. Small and medium issues run under a `sonnet` or `opus` controller that asks Fable through a read-only `advisor` subagent only at a decision or when it's stuck, and large work keeps a Fable controller.

The web check found no measured benchmark of staged against unstaged agent work, so the saving is what I expect from byte counts and model prices, and it isn't measured yet. The always-loaded files grew by 1,270 bytes (24,207 B to 25,477 B) for the stage table, while the on-demand delegation skill `delegation-details/SKILL.md` went from one 42,847-byte file read whole to a 2,580-byte index plus one file per step (2,300 B to 15,547 B). All seven commits are on `main` (`https://github.com/KaichenQu/dotfiles/compare/691f03c...327fa84`). Before they merged, a two-round Opus review caught one rollout-order gap and six defects the change had introduced, and they were all fixed first.

![One issue stays in one session across five tracker statuses; each stage loads only its own rule file, small fixes skip research, and non-Fable controllers consult a read-only Fable advisor with Question, Files, and Evidence.](../../Diagrams/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor.stage-flow.svg)

## Background and constraints

I run several coding-agent seats on one Mac. There's a Claude lead (Fable, the tightest quota, when I pick it by hand), worker seats (`claude2`, Gemini through `agy`, Codex, and a local Qwen seat called `claude4` that costs no quota), and an Orca relay bot that starts one controller session for each issue on the self-hosted Multica tracker. Global rules live in `~/.claude/`, where `rules/*.md` are always loaded and skills load on demand, `seats.py` picks seats and models, and `delegate_guard.py` is a PreToolUse hook (a check that runs before a tool call) that denies launches which break the rules.

Before 2026-12-20 every controller the bot started ran Fable for the whole life of an issue, so I paid Fable's rate even on turns that only read worker reports and ran commands. Any step that needed seat or launch rules also loaded `delegation-details/SKILL.md` whole, all 42,847 bytes of it.

I asked for a web check first and then approved six points as global rules with no trial period. I'll judge the change by watching my next few issues, so the step each issue is in has to be visible on the board.

1. One issue stays in one session; a tracker status only marks the step.
2. A research step runs on a mid-tier model and writes a short conclusion that quotes its evidence.
3. A step's rules are read at that step, never all up front.
4. A small fix skips research.
5. Cleanup stays bound to the merge, with its coverage checked.
6. Small and medium issues run under a Sonnet or Opus controller that asks Fable only at a decision or a stuck point; large work keeps a Fable controller.

## Candidate options

### Status-driven sessions or workflow handlers

The first option was to bind each tracker status to its own agent or workflow handler, say a planner agent in `research`, a builder in `in_progress` and a reviewer in `in_review`. The prompts stay cleanly separated and there's no long-lived controller session to look after. But every handoff drops working context, and in this setup a fresh subagent's first request averages about 67k tokens before it does any work, so splitting one issue across three or four sessions means paying that cold start three or four times.

### Claude Code's built-in `/advisor`

The second was to keep Sonnet or Opus controllers and turn on Claude Code's built-in `/advisor` command, which escalates hard turns to a stronger model with no custom subagent or hook code. However, Claude Code's documentation (`https://code.claude.com/docs/en/advisor.md`, read 2026-12-20) marks `/advisor` as deprecated and due to turn off on 2027-01-05 UTC for subscriptions, and it says "Claude Code has been optimized to run without Advisor, so we recommend choosing a single strong model with /model instead." It also re-reads the whole transcript uncached on each call and has no cap on consults.

### One session per issue with a guarded `advisor` subagent

The third keeps one controller session per issue. The controller sets tracker statuses itself with `--no-start` (change the status without starting an agent), `delegation-details/SKILL.md` is split into an index plus one file per step, the controller is sized at launch with `seats.py controller --size`, and advisor consults go to a read-only `advisor` subagent on Fable, with `delegate_guard.py` checking their format and count. The single session keeps its context, Multica shows each step change without spawning extra runs, advisor cost is limited to explicit questions backed by evidence, and nothing depends on a built-in that's going away. The price is a size gate, a single-use pick file, a new tracker status, and a guard path that has to stay in step with the bot's launch procedure outside the dotfiles repo.

## Decision

I went with the third one. Each issue keeps one session, the delegation skill is split by stage, and Fable consults go through a read-only `advisor` subagent that `delegate_guard.py` enforces.

The outside evidence for advisor mode is Anthropic's post `https://claude.com/blog/the-advisor-strategy` (2026-04-09), which measured Sonnet with an Opus advisor at +2.7 points on SWE-bench Multilingual for 11.9% less cost, with the API advisor tool returning 400 to 700 tokens. The web check didn't turn up any controlled comparison of staged against unstaged coding-agent workflows, so the savings I expect rest on the measured drop in prompt bytes and the price gap between Sonnet, Opus and Fable.

## Stage table and file sizes

The stage table now lives in `rules/delegation.md` § Stages:

| Stage | Tracker status | Who | Read at this stage |
| --- | --- | --- | --- |
| Size and launch | `todo` | the bot sizes the issue and launches the model `seats.py controller` prints | `advisor.md` § Size gate |
| Research | `research` (调研) | the controller sets it; a Sonnet reader does the reading | `research.md` |
| Build | `in_progress` | one writer per change | `seats.md`, `launch.md` |
| Review | `in_review` | `pre_push_review.sh` on another seat, fresh context | `orca-controller.md` |
| Merge and cleanup | `done` | the session before its report, the bot at the merge | `cleanup.md` |

Byte counts before and after splitting `delegation-details/SKILL.md`:

| Loaded when | Before | After |
| --- | --- | --- |
| Every session (`CLAUDE.md`, `RTK.md`, three rules files) | 24,207 B | 25,477 B |
| Any step that touched `delegation-details` | 42,847 B | 2,580 B index + that step's file |
| Size gate and consult (`advisor.md`) | - | 4,448 B |
| Research (`research.md`) | - | 2,300 B |
| Seat choice (`seats.md`) | - | 13,039 B |
| Worker launch (`launch.md`) | - | 15,547 B |
| Local-seat helpers (`claude4.md`) | - | 7,808 B |
| Controller wrap-up (`orca-controller.md`) | - | 4,302 B |
| Cleanup (`cleanup.md`) | - | 2,699 B |

So the always-loaded total is 1,270 bytes bigger because of the stage table, and in return a step that only needs research or cleanup now reads under 5.3 KB of skill text where it used to read 42.8 KB.

## Size gate, research step, and advisor contract

### Size gate

The bot sizes an issue from its text and runs `seats.py controller --size <size>`:

| Size | Scope | Controller model | Research |
| --- | --- | --- | --- |
| `small` | small fix or docs only | `sonnet` | skipped |
| `medium` | one [[PR]], one repo, up to about 400 changed lines (default when unknown) | `opus` | runs |
| `large` | more than one [[PR]], more than one repo, a contract, migration, data-model or architecture decision, or three or more parallel workers | `fable` while quota has room, else `opus` | runs |

`seats.py controller` prints the chosen model and stamps `~/.claude/logs/controller-pick.json`. `delegate_guard.py` lets the bot launch Fable once on a `fable` pick that's under 15 minutes old, and deletes the pick file when the launch passes. A lead that launches its own controller for a large piece uses `opus`, because only the bot may launch Fable.

### Research step

The reading runs on a Sonnet reader (`seats.py pick --task research`, seat order `claude2` then `agy`, never Codex). Its conclusion is at most two pages in five parts, posted to the issue: what exists with `file:line` and the quoted line, the commands run, the size, the recommended route, and open decisions. Whoever decides from that conclusion checks two or three of its citations first, because a strong model that only gets a summary ends up reasoning about files it hasn't read.

### Advisor consult

A consult is one `Agent` call to `~/.claude/agents/advisor.md` (`tools: Read, Grep, Glob`, `maxTurns: 20`, `omitClaudeMd: true`) running Fable. The advisor sees none of the caller's transcript, so the guard denies any consult whose prompt lacks one of three labelled sections, `Question:`, `Files:` and `Evidence:` (verbatim lines, never a summary). If one session consults more than three times, the issue was really a large one, and the guard starts reminding from the fourth.

## Tracker change

The self-hosted Multica workspace got a custom status `research` (display name `调研`), created with `--category started` (the API response stores it as `"category": "in_progress"`) and added to the Default workflow with `{"handler":{"type":"none"}}`. One sentence went into the workspace context (27,124 B to 27,453 B) saying that no agent starts, replies or reports because an issue is in `research`.

Snapshots of the status list, Default workflow and workspace context were saved before and after the change. Two live checks then showed that it was safe and could be rolled back.

1. On one of my open `in_review` issues with 4 recorded agent runs, `multica issue status <id> research --no-start` moved it to `research`. Thirteen seconds later `issue runs` still showed 4 runs. 17 seconds after the switch, `issue status <id> in_review --no-start` put it back, and about 7.5 minutes after that `issue runs` still showed 4 runs.
2. Running `workflow update <id> --steps-file rollback-steps.json --map research=in_progress --dry-run` confirmed the rollback path:

```json
{"dry_run": true, "plan": {"affected_issues": 0, "required": [], "total_issues": 0, "unchanged": []}}
```

## Execution and what the review caught

The Fable lead coordinated the work. Three Sonnet subagents swept 30 repositories for conflicting instruction lines (2 repos had contradictions and 3 only had duplicates), another Sonnet subagent did the docs lookup, and a Sonnet teammate wrote the `seats.py` and `delegate_guard.py` changes with tests. The local Qwen seat (`claude4`) wasn't used this time. The local checks finished with `delegate_guard: 225/225 ok` and `seats: all checks passed`.

After that an Opus subagent reviewed the first four commits in two rounds and caught one rollout-order problem and six defects, all of them introduced by this change and all fixed before merging.

1. The enforcement shipped before the procedure that satisfies it. The guard began denying any Fable launch without a fresh `seats.py controller` pick, while the bot's launch instructions live outside the dotfiles repo in files the worker couldn't edit. The fix was a replacement-text file (`bot-procedure-changes.md`) for the bot to apply before its next launch, plus a deny message that names the exact command to run.
2. It wrote before it printed. `seats.py controller` wrote `controller-pick.json` before printing the model, and inside the Bash sandbox `~/.claude/logs` isn't writable, so the command raised `PermissionError` and printed nothing, even for `small`. Now it prints first (flushed) and then writes, and on `OSError` it reports on stderr and exits 1 only for `fable`.
3. There was one global pick slot, so a single `fable` pick allowed any number of Fable launches for 15 minutes. Now an allowed launch deletes the pick file.
4. A rule asked for something its own guard forbids. The rules told every controller it could spawn an Opus subagent for an investigation, but the model ladder caps a child at its parent's tier, so a Sonnet controller would be denied. The line did no harm while every controller ran Fable and broke as soon as controllers were sized. It now says "Opus, under an Opus or Fable controller".
5. The documented scope was wider than the guard. The size gate claimed to cover controllers a lead launches, even though only the bot may launch Fable, so a lead's controller for a large piece now runs `opus`.
6. There was a path no hook sees. A `SendMessage` follow-up to a finished advisor gets around both the three-part check and the consult counter, because the hook matches `Agent` and not `SendMessage`. `advisor.md` now spells this out as a limit: one call per question, and a follow-up is a new consult.

In the second round the reviewer also checked `bot-procedure-changes.md` against the bot's actual files (`relay.md` and `multica-handoff.md`). It caught find/replace anchors that started or ended mid-line and would have produced `4. 4. Before...` and `file::` on a literal paste, and it spotted two leftovers, the Opus-investigation line inside the bot's spec blockquotes and `open-work-scan.py:82` missing `"research"` in its orphan-status loop. Everything was fixed before `main` was fast-forwarded.

There was one small housekeeping slip at the very end. After running the tests, the lead ran `rm -rf dot_claude/scripts/__pycache__` to drop an untracked `.pyc`, which also deleted a tracked file (`flash_client.cpython-314.pyc`). `git status --short` showed the ` D` right away and `git checkout --` brought it back.

## Out of scope (YAGNI)

There's no trial period, because I chose to ship the six rules directly and judge them on real issues.

There's also no automation per status. Multica's `research` step stays `{"handler":{"type":"none"}}`, so the tracker shows which stage an issue is in without starting sessions.

And there's no `SendMessage` advisor hook. Follow-ups to a finished advisor need a new consult, and that stays a documented limit of the rule with no second hook path.

## Lessons and small tricks

Under tier-keyed guards, changing who runs on which model also changes which existing rules are still legal. Next time I move a session or controller to another tier, I'll re-read every rule against the guard, and I'll ship new guard requirements together with the callers that satisfy them ([[rule-and-guard-changes-recheck-callers]]).

A CLI that both prints a decision and records state on disk has to print first, since a sandboxed caller may only need stdout while the state path is read-only ([[print-result-before-writing-sandboxed-state]]).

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
