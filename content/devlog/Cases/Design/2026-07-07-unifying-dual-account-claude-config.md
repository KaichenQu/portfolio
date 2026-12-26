---
type: case-design
date: 2026-07-07
tags: [design, infra, claude-code, chezmoi, security]
aliases: [two claude accounts one config, symlink claude settings, hooks never fired, guard hooks reading missing env var, prune unused agents and skills]
status: solved
publish: true
---
# Unifying two Claude accounts' config and clearing out dead hooks

I use two Claude Code accounts, each with its own configuration folder, and I asked Claude to audit both from top to bottom and find what should be improved. The worst finding was that two hand-written guard hooks had never fired. These are scripts that check a tool call before it runs, and the two were meant to block writes to environment files and a delete of the whole root folder, but they read an environment variable that doesn't exist and let everything through. The two accounts also held full copies of the same config, and the copies no longer matched.

The guards were rewritten, and the second account's shared content became symbolic links to the first's, so one edit now shows up on both sides. The same pass deleted the hooks that did nothing, moved the keys out of a file anyone on the machine could read, and archived half of the local agents and skill entries.

## Findings

In order of severity:

| Problem | What showed it | Fix |
| --- | --- | --- |
| Two guard hooks never fired | They read `$CLAUDE_TOOL_INPUT`, which Claude Code doesn't provide | One became a permission rule, the other a script that reads stdin |
| 9 of 13 claudekit hooks never ran any real logic | The execution stats have records for only 4 | Deleted; quality checks are run by hand |
| The state file had split in two | One copy was last written on 6/25, the other was still being written that day | One global setting for the config folder |
| Keys in plaintext in a shell startup file | The file's permission was 644 | Keys go to a separate file with permission 0600 |
| Both accounts held full copies | More than 40 agent files were out of sync | Symbolic links |
| Every session loaded descriptions for 42 agents and 73 skills | More than a dozen unrelated experts and 12 overlapping frontend skills | Archived: agents from 36 to 18, skill entries from 24 to 12 |

## Causes

The guard hooks failed silently. The variable was empty, so the pattern matched nothing, the hook exited 0 and the call went through, looking exactly as if nothing was wrong. The debug log showed what a hook really receives, which is JSON on standard input, and a subagent confirmed it in the official docs:

```bash
tail ~/.claude/logs/hook-debug.log
# JSON keys: ['session_id', ..., 'tool_input', 'tool_response', ...]  ← stdin JSON
```

The state split because sessions started through a shell alias used one file, while the IDE and bare launches used another. That's why one MCP server showed up only in the first account's alias sessions.

The plaintext keys were first misread as an unfinished migration. An earlier change had encrypted them in the dotfiles repository, but its template decrypts them inline, so applying it writes plaintext into the target file by design. Any process that reads that file could see them, Claude included.

## Options

For sharing config between the two accounts there were three ways:

| | A: symbolic links (picked) | B: chezmoi templates | C: copies synced by hand once |
| --- | --- | --- | --- |
| For | One edit shows up on both sides with nothing to maintain, and the skills folder already worked this way | Versioned and portable across machines | The least work |
| Against | The second account can't customize the shared parts, which it never did anyway | Every edit needs an apply, and differences between accounts need template variables | They had already drifted once and would drift again |

I went with A. B cost too much to maintain, and the drift in front of me had already ruled out C. Each account keeps its own settings file.

```mermaid
flowchart TB
  E["~/.zshenv<br/>CLAUDE_CONFIG_DIR=~/.claude"]
  A1["claude1 / IDE / bare launch<br/>~/.claude (settings + state)"]
  A2["claude2 alias<br/>~/.claude-account2 (settings + state)"]
  S["shared content<br/>agents/ commands/ scripts/ skills/ CLAUDE.md"]
  C["chezmoi source repo<br/>dot_claude/ + dot_zshenv + ciphertext"]
  E --> A1
  A2 -- symlink --> S
  A1 --> S
  C -- manages --> A1
  classDef fix fill:#fdd
  class E,S fix
```

Claude confirmed the remaining decisions with me. Agents and skills are archived and no source file is deleted. The guard for deletions keeps its old patterns, and each one was checked against a hand-built input. Subagents move from Haiku to Sonnet through an environment variable, and since the docs confirm that it takes priority over an agent's own model setting, keeping Haiku for a few of them isn't possible.

## Interruptions

Partway through, the check that decides whether an action may run stopped Claude. It classed editing Claude's own settings and creating a shell startup file as self-modification and persistent changes, and my approving the plan didn't count for those two steps. Claude got my authorization item by item, retried, and it went straight through.

Two commands on the encrypted keys file were left for me to run by hand, because the file's name matches the default protection pattern. The protection was working as intended, so it wasn't worked around.

## Leftovers

- The three keys haven't been rotated, and that part is mine to do. They sat in a readable file for a while, so reissuing them is still advisable and the risk is still open.
- A third account has the same duplication and was left alone.
- There was no full apply of the dotfiles, because the templates still held unapplied changes that had nothing to do with this work.
- Nothing loads archived agents automatically per project. If I need one, I'll move it back.

## Lessons

Check that a hook really runs. A dead hook that exits 0 looks exactly like a normal pass, and both guards here were installed and never ran. The execution log or stats show it, and so does feeding the hook a hand-built input. It's the same shape of problem as [[config-on-disk-is-not-config-in-effect]].

Look at what a hook receives before writing it. Claude Code hooks get their input only as JSON on standard input, and reading the debug log first is safer than reciting the docs from memory.

If a declarative permission rule is enough, don't write a hook. It's one less process, and one less thing that can be installed and never run.

For config shared between accounts, separate settings plus linked content is the cheapest split to maintain.

When a change touches Claude's own config or a shell startup file, settle the authorization up front. This time the work ran into it halfway.

A file that chezmoi manages has to be pushed back to its source after an edit, or the next apply reverts it. A file rendered from a template is the exception and can only be changed in the template.

## References

- The rule that replaced one guard: `Read/Edit/Write(**/.env*)`; the script that replaced the other: `~/.claude/scripts/hooks_guard_rm.py`
- Hook execution stats: `~/.claudekit/logs/hook-stats.json`
- The state files: `~/.claude.json` and `~/.claude/.claude.json`; the setting that unifies them is `CLAUDE_CONFIG_DIR` in `~/.zshenv`
- The subagent model: `CLAUDE_CODE_SUBAGENT_MODEL`
- The keys: rendered to `~/.secrets.sh`, which `.zshrc` sources
- Pushing an edit back to the dotfiles source: `chezmoi re-add`; `.zshrc` is changed only through `dot_zshrc.tmpl`

## Related

- [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]: this pass replaced its inline decrypt with a separate 0600 file
- [[2026-06-29-chezmoi-platform-template-breaks-decryption]]
- [[merge-old-config-before-templating]]
- [[config-on-disk-is-not-config-in-effect]]
- [[verify-hooks-fire-before-trusting-them]]
- [[chezmoi]] · [[age]] · [[MCP]]
