---
type: moc
tags: [moc, claude-code, multi-agent, context-engineering, hooks, mcp, llm]
---
# Agentic engineering

25 notes. Cross-cuts `Cases/`, `Agents/`, `Glossary/`.

![Effective config, hook logs and cross-pane ownership checks expose three different sources of agent failures.](../Diagrams/agentic-engineering.control-surfaces.svg)

## Silent config failures

Neither mistake raises an error: a config file the tool never reads, and a dropped import that held the only copy of a rule.

- [[mcp-server-config-location]] — global MCP config lives in `CLAUDE_CONFIG_DIR/.claude.json`, not a hand-written `.mcp.json`
- [[trimming-config-files-needs-a-sole-copy-check]] — deleting text and dropping an `@import` look identical in a diff

## Hooks and guards

A guard that is too broad and a guard that silently does nothing fail identically from the outside.

- [[verify-hooks-fire-before-trusting-them]] — a hook exiting 0 without running looks like a hook that works
- [[widening-a-hook-matcher-revisits-every-rule]] — widening a matcher changes what every existing rule means
- [[env-file-protection-patterns-fire-on-non-secret-operations]] — name matching, not access intent
- [[npm-ci-eperm-inside-the-command-sandbox]] — npm blames root-owned files for a sandbox write denial; give it a cache under `$TMPDIR`
- [[rule-and-guard-changes-recheck-callers]] — changing session model tiers can make old subagent rules illegal under tier guards; ship new guard checks with their callers
- [[print-result-before-writing-sandboxed-state]] — print and flush a CLI's decision before writing state under `$HOME`, so a sandbox `PermissionError` does not drop stdout
- [[root-cause-a-gate-flake-instead-of-bypassing-the-gate]] — reproduce under load and fix the test; never `--no-verify`, raise the timeout or add reruns

## Multi-agent work

- [[multi-agent-dead-code-deletion-needs-repo-wide-grep]] — file ownership says who writes a file, never who uses whose class
- [[review-delegated-visual-work-by-opening-the-screenshots]] — open the `after` files before merging, then one bounded second round
- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] — four Codex worktrees, four independent reviews (3 reverted, 2 reworked) and one 95-commit linear cherry-pick; `-c service_tier=ultrafast` silently fell back to standard speed
- [[watch-worker-idle-and-marker-not-file-size]] — the lesson: poll terminal idleness and a completion heading, not `[ -s <report> ]`
- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]] — claude2 built it, Gemini, Claude Opus and Codex reviewed it; three rounds of race bugs in a self-designed rescue until prior-art research removed it, then 28 + 10 findings triaged and rechecked as a closed list
- [[look-up-prior-art-before-designing-job-recovery]] — the lesson: check how the mature projects handle the failure before inventing a recovery mechanism
- [[2026-12-27-hand-written-site-moved-to-astro-with-a-pixel-diff-as-the-referee]] — parallel worker branches ported an eight-page company site to Astro 7 and strict TypeScript against a pixel, DOM and static-file parity kit built first as the referee

## Guardrails that live in the server, not the prompt

- [[post-edit-formatter-drops-an-import-added-before-its-use]] — the hook that turned a two-step edit into a `NameError`

## Model service readiness

- [[probe-every-routed-model-after-deploy]] — send one real request per routed model in deploy and health checks

## Terms

- [[MCP]] · [[newapi]]
