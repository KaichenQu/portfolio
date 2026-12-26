---
type: agent-lesson
date: 2026-12-20
tags: [hooks, guard, multi-agent, claude-code]
aliases: [new guard blocks documented workflow, rules and hooks out of sync, tightening model tier permissions]
---
# Re-read rules against tier guards and ship new guard checks with their callers

**Mistake**: When controller sessions were sized down from Fable to `sonnet`/`opus`/`fable` and `delegate_guard.py` began requiring a fresh `seats.py controller` pick before any Fable launch, two mismatches slipped in until an Opus pre-merge review caught them. First, `rules/delegation.md` and the bot's spec blockquotes still told every controller it could spawn an Opus subagent for an investigation, which the model ladder denies under a Sonnet controller. Second, the guard started enforcing the pick file while the bot's launch procedures lived outside the repo and had not yet been updated to run `seats.py controller`.

**Root cause**: A rule that was harmless under one fixed model tier becomes reachable and illegal as soon as sessions run on lower tiers. Separately, tightening a PreToolUse guard without shipping or ordering the caller update breaks the live caller on its next run.

**Rule going forward**:
- Whenever a change alters which model tier a session or controller runs on, grep every rule file and prompt template for subagent model names (`opus`, `fable`, `sonnet`) and verify each against the model-ladder guard.
- When a guard begins requiring a new prerequisite (a pick file, flag, or format), ship the caller update in the same rollout, or document the exact apply-first order and make the deny message print the command that satisfies it.
- State any unhooked bypass path (such as `SendMessage` follow-ups when the hook matches `Agent`) directly in the rule.

**Source**: [[2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor]] (full case, with the review findings).
