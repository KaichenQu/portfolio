---
type: case-design
date: 2026-12-20
tags: [design, multi-agent, claude-code, context-engineering, hooks, dotfiles, chezmoi]
status: solved
publish: true
---
# Binding coding-agent stages to tracker status and a Fable advisor

On 2026-12-20 the global agent rules in the owner's [[chezmoi]] dotfiles repository were restructured to cut token spend without changing output quality. Every issue still runs inside one controller session, while the self-hosted Multica tracker's statuses mark which step the session is in and which single rule file it loads. Small and medium issues now run under a `sonnet` or `opus` controller that consults Fable, the scarcest quota tier, only at a decision or a stuck point through a read-only `advisor` subagent. Large work keeps a Fable controller.

==No measured benchmark of staged against unstaged agent work was found, so the saving here is expected from byte counts and model prices, not measured yet.== The always-loaded files grew by 1,270 bytes (24,207 B to 25,477 B) for the stage table, while the on-demand delegation skill shrank from one 42,847-byte file read whole to a 2,580-byte index plus one file per step (2,300 B to 15,547 B). All seven commits landed on `main` (`https://github.com/KaichenQu/dotfiles/compare/691f03c...327fa84`), after a two-round Opus review caught one rollout-order gap and six defects introduced by the change.

![One issue stays in one session across five tracker statuses; each stage loads only its own rule file, small fixes skip research, and non-Fable controllers consult a read-only Fable advisor with Question, Files, and Evidence.](../../Diagrams/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor.stage-flow.svg)

## Background and constraints

One developer runs several coding-agent seats on one Mac: a Claude lead (Fable when the owner picks it), worker seats (`claude2`, Gemini through `agy`, Codex, and a local Qwen seat called `claude4` that costs no quota), and an Orca relay bot that starts one controller session per issue from the self-hosted Multica tracker. Global rules live in `~/.claude/`: `rules/*.md` are always loaded, skills load on demand, `seats.py` picks seats and models, and `delegate_guard.py` is a PreToolUse hook that denies launches breaking those rules.

Before 2026-12-20 every bot-started controller ran Fable for the full life of an issue, paying Fable's rate on every turn, including the ones that only read worker reports and ran commands. Any step that needed seat or launch rules also loaded `delegation-details/SKILL.md` whole at 42,847 bytes.

The owner asked for a web check first, then approved six points as global rules with no trial period. He will judge the change by watching his next issues, so the step an issue is in has to be visible on the board:

1. One issue stays in one session; a tracker status only marks the step.
2. A research step runs on a mid-tier model and writes a short conclusion that quotes its evidence.
3. A step's rules are read at that step, never all up front.
4. A small fix skips research.
5. Cleanup stays bound to the merge, with its coverage checked.
6. Small and medium issues run under a Sonnet or Opus controller that asks Fable only at a decision or a stuck point; large work keeps a Fable controller.

## Candidate options

### Status-driven sessions or workflow handlers

- Approach: bind each tracker status to its own agent or workflow handler (a planner agent in `research`, a builder in `in_progress`, a reviewer in `in_review`).
- Pros: clean separation of prompts per status; no long-lived controller session.
- Cost: every handoff drops working context, and a fresh subagent's first request in this setup averages about 67k tokens before it does any work. Splitting one issue across three or four sessions multiplies that cold-start bill.

### Claude Code's built-in `/advisor`

- Approach: keep Sonnet or Opus controllers and enable Claude Code's built-in `/advisor` command to escalate hard turns to a stronger model.
- Pros: zero custom subagent or hook code.
- Cost: Claude Code's documentation (`https://code.claude.com/docs/en/advisor.md`, read 2026-12-20) marks `/advisor` deprecated and scheduled to turn off on 2027-01-05 UTC for subscriptions, stating: "Claude Code has been optimized to run without Advisor, so we recommend choosing a single strong model with /model instead." It also re-reads the entire transcript uncached on each call and offers no cap on consults.

### One session per issue with a guarded `advisor` subagent

- Approach: keep one controller session per issue, let the controller set tracker statuses with `--no-start`, split `delegation-details/SKILL.md` into an index plus one file per step, size the controller at launch via `seats.py controller --size`, and implement advisor consults as a read-only `advisor` subagent on Fable guarded by `delegate_guard.py`.
- Pros: preserves single-session context, keeps step transitions visible on Multica without spawning extra runs, bounds advisor cost to explicit evidence-backed questions, and does not depend on a deprecated built-in feature.
- Cost: adds a size gate, a single-use pick file, a new tracker status, and a new guard path that has to stay aligned with the bot's launch procedures outside the dotfiles repo.

## Decision

==Keep one session per issue, split the delegation skill by stage, and route Fable consults through a read-only `advisor` subagent enforced by `delegate_guard.py`.==

The evidence behind advisor mode comes from Anthropic's post `https://claude.com/blog/the-advisor-strategy` (2026-04-09), which measured Sonnet with an Opus advisor at +2.7 points on SWE-bench Multilingual for 11.9% less cost, with the API advisor tool returning 400 to 700 tokens. No controlled comparison of staged against unstaged coding-agent workflows was found during the web check. The expected savings here rest on the measured prompt byte drop and the tier price gap between Sonnet, Opus, and Fable.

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

The always-loaded total grew by 1,270 bytes for the stage table. A step that only needs research or cleanup now reads under 5.3 KB of skill text instead of 42.8 KB.

## Size gate, research step, and advisor contract

### Size gate

The bot sizes an issue from its text and runs `seats.py controller --size <size>`:

| Size | Scope | Controller model | Research |
| --- | --- | --- | --- |
| `small` | small fix or docs only | `sonnet` | skipped |
| `medium` | one [[PR]], one repo, up to about 400 changed lines (default when unknown) | `opus` | runs |
| `large` | more than one [[PR]], more than one repo, a contract, migration, data-model or architecture decision, or three or more parallel workers | `fable` while quota has room, else `opus` | runs |

`seats.py controller` prints the chosen model and stamps `~/.claude/logs/controller-pick.json`. `delegate_guard.py` permits one Fable launch by the bot on a `fable` pick under 15 minutes old and deletes the pick file when it passes. A lead launching its own controller for a large piece uses `opus`, because only the bot may launch Fable.

### Research step

Reading runs on a Sonnet reader (`seats.py pick --task research`, seat order `claude2` then `agy`, never Codex). Its conclusion is at most two pages in five parts: what exists with `file:line` and the quoted line, the commands run, the size, the recommended route, and open decisions, posted to the issue. Whoever decides from that conclusion checks two or three of its citations first, because a strong model handed only a summary reasons about files it has not read.

### Advisor consult

The consult is one `Agent` call to `~/.claude/agents/advisor.md` (`tools: Read, Grep, Glob`, `maxTurns: 20`, `omitClaudeMd: true`) running Fable. Because the advisor sees none of the caller's transcript, the guard denies any consult whose prompt lacks three labelled sections: `Question:`, `Files:`, and `Evidence:` (verbatim lines, never a summary). More than three consults in one session means the issue was large; the guard reminds from the fourth.

## Tracker change

The self-hosted Multica workspace gained a custom status `research` (display name `调研`), created with `--category started` (stored as `"category": "in_progress"` in the API response) and added to the Default workflow with `{"handler":{"type":"none"}}`. One sentence was added to the workspace context (27,124 B to 27,453 B) stating that no agent starts, replies, or reports because an issue is in `research`.

Snapshots of the status list, Default workflow, and workspace context were saved before and after the change. Two live checks confirmed both safety and reversibility:

1. On one of the owner's open `in_review` issues with 4 recorded agent runs, `multica issue status <id> research --no-start` moved the issue to `research`. Thirteen seconds later `issue runs` still showed 4 runs; 17 seconds after the switch `issue status <id> in_review --no-start` restored it; about 7.5 minutes after restoration `issue runs` still showed 4 runs.
2. Running `workflow update <id> --steps-file rollback-steps.json --map research=in_progress --dry-run` confirmed the rollback path:

```json
{"dry_run": true, "plan": {"affected_issues": 0, "required": [], "total_issues": 0, "unchanged": []}}
```

## Execution and what the review caught

The Fable lead coordinated the work: three Sonnet subagents swept 30 repositories for conflicting instruction lines (two repos had contradictions, three had duplicates only), a Sonnet subagent ran the docs lookup, and a Sonnet teammate implemented the `seats.py` and `delegate_guard.py` changes with tests. The local Qwen seat (`claude4`) was not used. Local checks finished with `delegate_guard: 225/225 ok` and `seats: all checks passed`.

An Opus subagent then reviewed the first four commits in two rounds and caught one rollout-order problem and six defects, all introduced by this change and all fixed before merging:

1. **Enforcement shipped before the procedure that satisfies it.** The guard began denying any Fable launch without a fresh `seats.py controller` pick, while the bot's launch instructions live outside the dotfiles repo in files the worker could not edit. Fixed by writing a replacement-text file (`bot-procedure-changes.md`) for the bot to apply before its next launch, and making the deny message name the exact command to run.
2. **Write before print.** `seats.py controller` wrote `controller-pick.json` before printing the model. Inside the Bash sandbox `~/.claude/logs` is not writable, so the command raised `PermissionError` and printed nothing even for `small`. Fixed by printing first (flushed), then writing; on `OSError` it reports on stderr and exits 1 only for `fable`.
3. **One global pick slot.** A single `fable` pick allowed unlimited Fable launches for 15 minutes. Fixed so an allowed launch deletes the pick file.
4. **A rule its own guard forbids.** The rules told every controller it could spawn an Opus subagent for an investigation. The model ladder caps a child at its parent's tier, so a Sonnet controller would be denied. The line was harmless while every controller ran Fable and broke the moment controllers were sized. Fixed to "Opus, under an Opus or Fable controller".
5. **Scope against the guard.** The size gate claimed to cover controllers a lead launches, even though only the bot may launch Fable. Fixed so a lead's controller for a large piece runs `opus`.
6. **A path no hook sees.** A `SendMessage` follow-up to a finished advisor bypasses both the three-part check and the consult counter because the hook matches `Agent`, not `SendMessage`. Documented as a limit in `advisor.md`: one call per question, and a follow-up is a new consult.

In the second review round, the reviewer checked `bot-procedure-changes.md` against the bot's actual files (`relay.md` and `multica-handoff.md`), caught mid-line find/replace anchors that would have produced `4. 4. Before...` and `file::` on a literal paste, and spotted two leftovers (the Opus-investigation line inside the bot's spec blockquotes and `open-work-scan.py:82` missing `"research"` in its orphan-status loop). All were fixed before fast-forwarding `main`.

One small housekeeping slip happened at the very end: after running tests, the lead ran `rm -rf dot_claude/scripts/__pycache__` to drop an untracked `.pyc`, which also deleted a tracked file (`flash_client.cpython-314.pyc`). `git status --short` caught the ` D` immediately and `git checkout --` restored it.

## Out of scope (YAGNI)

- No trial period: the owner chose to ship the six rules directly and judge them on real issues.
- No per-status automation: Multica's `research` step stays `{"handler":{"type":"none"}}`, so the tracker displays stage state without starting sessions.
- No `SendMessage` advisor hook: follow-ups to a finished advisor stay a documented rule limit, with no second hook path.

## Lessons and small tricks

- Changing who runs on which model changes which existing rules remain legal under tier-keyed guards; re-read every rule against the guard and ship new guard requirements together with the callers that satisfy them ([[rule-and-guard-changes-recheck-callers]]).
- A CLI that both prints a decision and records state on disk must print first, because a sandboxed caller may only need stdout while the state path is read-only ([[print-result-before-writing-sandboxed-state]]).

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
