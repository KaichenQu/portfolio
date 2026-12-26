---
type: agent-lesson
date: 2026-12-01
tags: [multi-agent, orca, shell, automation]
aliases: [report read before worker finished, wait loop fires too early, detect agent is done]
---
# Wait on worker terminal idleness and a completion heading, not `[ -s <report> ]`

**Mistake**: the lead waited for four parallel Codex workers with `until [ -s "$R" ]; do sleep 30; done; sleep 20`. It fired twice on unfinished drafts while the worker was still active: one report still held 14 unfilled template placeholders (`COMMIT_TABLE`, `VERIFICATION_TABLE`, `SUPERLINE` and others), and another had written only 29 of an eventual 169 lines.

**Root cause**: workers often scaffold or stream their report file midway through a run. A non-empty file proves the file was created, not that the worker finished writing it or exited its turn.

**Rule going forward**:
- Require both conditions in the watcher loop: the worker terminal shows no `esc to interrupt` across two reads 45 s apart, AND the report contains a final marker heading agreed in the brief (e.g. `Round 2` or `FINAL-REPORT-COMPLETE`).
- Before handing a report to review or integration, grep for unfilled uppercase placeholders (`^[A-Z_]{6,}$|TODO|TBD|PLACEHOLDER`) and verify `git status --short` in the worker worktree is clean.

Source: [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]]
