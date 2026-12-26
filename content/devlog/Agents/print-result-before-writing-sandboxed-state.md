---
type: agent-lesson
date: 2026-12-20
tags: [sandbox, cli, claude-code]
aliases: [CLI prints nothing PermissionError, output lost when log write fails, home directory not writable]
---
# Print the result before writing sandboxed state files

**Mistake**: `seats.py controller --size <size>` wrote its pick stamp to `~/.claude/logs/controller-pick.json` before printing the chosen model to stdout. Inside the Bash sandbox `~/.claude/logs` is not writable, so the command raised `PermissionError` and printed nothing even for `--size small`, which never needs the pick file.

**Root cause**: Combining a read-only decision output with a side-effect write under `$HOME` makes the whole command fail before stdout is emitted whenever a sandbox blocks the write path.

**Rule going forward**:
- In any CLI that both prints a decision and stamps a log or state file, print and flush the result first, then attempt the write.
- Catch `OSError` on the state write, report it on stderr, and exit non-zero only when the caller actually depends on the written file (for example, `fable` launches that a guard will verify against the pick file).

**Source**: [[2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor]] (full case, with the review findings).
