---
type: moc
tags: [moc, claude-code, multi-agent, context-engineering, hooks, mcp, llm]
---
# Agentic engineering

40 notes. Cross-cuts `Cases/`, `Techniques/`, `Agents/`, `Glossary/`.

![Effective config, hook logs and cross-pane ownership checks expose three different sources of agent failures.](../Diagrams/agentic-engineering.control-surfaces.svg)

## Declared config vs config in effect

The single most repeated root cause here. Four notes, four different layers, same shape.

- [[mcp-server-config-location]] — global MCP config lives in `CLAUDE_CONFIG_DIR/.claude.json`, not a hand-written `.mcp.json`
- [[2026-06-22-tradingview-mcp-not-registering]] — server configured, absent from `/mcp`
- [[2026-07-25-subagents-disabled-by-stale-subscription-cache]] — every local file correct, the cached subscription tier was stale
- [[config-on-disk-is-not-config-in-effect]] — the habit that catches all three

## Hooks and guards

A guard that is too broad and a guard that silently does nothing fail identically from the outside.

- [[verify-hooks-fire-before-trusting-them]] — a hook exiting 0 without running looks like a hook that works
- [[widening-a-hook-matcher-revisits-every-rule]] — widening a matcher changes what every existing rule means
- [[env-file-protection-patterns-fire-on-non-secret-operations]] — name matching, not access intent
- [[check-hook-logs-when-an-agent-claims-no-permission]] — read the guard's log, not the agent's paraphrase
- [[npm-ci-eperm-inside-the-command-sandbox]] — npm blames root-owned files for a sandbox write denial; give it a cache under `$TMPDIR`
- [[rule-and-guard-changes-recheck-callers]] — changing session model tiers can make old subagent rules illegal under tier guards; ship new guard checks with their callers
- [[print-result-before-writing-sandboxed-state]] — print and flush a CLI's decision before writing state under `$HOME`, so a sandbox `PermissionError` does not drop stdout
- [[2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]] — a new pre-push hook blocked two pushes under load; both failures were test bugs with a load dependency, not gate bugs
- [[root-cause-a-gate-flake-instead-of-bypassing-the-gate]] — reproduce under load and fix the test; never `--no-verify`, raise the timeout or add reruns

## Context engineering

- [[2026-07-25-trimming-claude-md-and-splitting-agents-index]] — splitting an always-loaded file into entry point and index
- [[2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor]] — binding stage rules to Multica statuses, splitting a 42.8 KB skill into per-step files, and routing Fable consults through a guarded read-only advisor subagent
- [[trimming-config-files-needs-a-sole-copy-check]] — deleting text and dropping an `@import` look identical in a diff
- [[2026-07-07-unifying-dual-account-claude-config]] — two accounts, one config tree, dead hooks removed

## Multi-agent work

- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]] — four agents split by file ownership, and the boundary that leaked
- [[multi-agent-dead-code-deletion-needs-repo-wide-grep]] — the lesson that came out of it
- [[parallel-claude-code-sessions-with-git-worktrees]] — the isolation mechanism

- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]] — a Codex team rebuilt a web UI in one 5773-line PR; the controller's screenshot review found five defects that 248 pairs and six review rounds had passed
- [[review-delegated-visual-work-by-opening-the-screenshots]] — the lesson: open the `after` files before merging, then one bounded second round
- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] — four Codex worktrees, four independent reviews (3 reverted, 2 reworked) and one 95-commit linear cherry-pick; `-c service_tier=ultrafast` silently fell back to standard speed
- [[watch-worker-idle-and-marker-not-file-size]] — the lesson: poll terminal idleness and a completion heading, not `[ -s <report> ]`
- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]] — claude2 built it, Gemini, Claude Opus and Codex reviewed it; three rounds of race bugs in a self-designed rescue until prior-art research removed it, then 28 + 10 findings triaged and rechecked as a closed list
- [[2026-12-25-blog-redesign-built-by-three-agents-on-one-contract]] — three parallel writer agents rebuilt the blog in one worktree against a frozen three-point contract, followed by a fresh-context diff review (5 defects fixed) and baseline-diff test verification
- [[2026-12-25-rewriting-seventy-notes-so-a-newcomer-can-follow-them]] — nine writers on disjoint files rebuilt the notes and other readers checked the facts; judges on the writers' model missed the stiff Chinese
- [[look-up-prior-art-before-designing-job-recovery]] — the lesson: check how the mature projects handle the failure before inventing a recovery mechanism
- [[triage-review-findings-then-recheck-a-closed-list]] — the method that made the reviews converge

## Guardrails that live in the server, not the prompt

- [[post-edit-formatter-drops-an-import-added-before-its-use]] — the hook that turned a two-step edit into a `NameError`

## LLM proxies

- [[2026-06-25-newapi-model-listed-but-unusable]] — listed is not usable
- [[verifying-an-llm-proxy-serves-the-real-model]] — the response-shape decision tree from that case
- [[MCP]] · [[newapi]]
