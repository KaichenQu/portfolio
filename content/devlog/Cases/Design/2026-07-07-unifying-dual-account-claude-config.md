---
type: case-design
date: 2026-07-07
tags: [design, infra, claude-code, chezmoi, security]
aliases: [two claude accounts one config, symlink claude settings, hooks never fired, guard hooks reading missing env var, prune unused agents and skills]
status: solved
publish: true
---
# Unifying two Claude accounts' config and clearing out dead hooks

## Background and constraints

I asked Claude to audit my two Claude Code configurations from top to bottom and find what should be improved. They belong to two accounts, claude1 (`~/.claude`) and claude2 (`~/.claude-account2`), which switch `CLAUDE_CONFIG_DIR` through `.zshrc` aliases. The worst finding was that two hand-written guard hooks had never fired, because they read an environment variable that doesn't exist, and the two accounts also held full copies of the config that no longer matched. The fix was to rewrite the guards and symlink claude2's shared content back to claude1's.

By severity, this is what the audit found:

1. Two hand-written PreToolUse guard hooks (scripts that check a tool call before it runs) had never once fired. The hooks in settings.json that block `.env` writes and `rm -rf /` both read the `$CLAUDE_TOOL_INPUT` environment variable, but Claude Code doesn't provide that variable at all, since hook input arrives only as stdin JSON. The variable was empty, so grep matched nothing, the hook exited 0, and the call went through silently, looking exactly like nothing was wrong.
2. 9 of 13 claudekit hooks had zero execution records. `~/.claudekit/logs/hook-stats.json` had entries only for file-guard and three Stop hooks. The six PostToolUse `*-changed` hooks and three `*-project` hooks had never run any real logic, yet every edit and every stop still spawned their processes for nothing.
3. The state file had split in two. `~/.claude.json` (mtime 6-25) and `~/.claude/.claude.json` (still being written that day) both existed, because alias launches used the latter while IDE and bare launches used the former, and that's why the tradingview [[MCP]] only showed up inside claude1's alias sessions.
4. Keys were being rendered in plaintext into a 644 `.zshrc`. The approach from [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]] decrypts inline in the template with `{{ include "encrypted_secrets.sh.age" | decrypt -}}`. The source repo holds ciphertext, but after apply the plaintext lands in a world-readable `.zshrc`, where any process that reads the file can see it, Claude included.
5. Both accounts held full copies, and they had already drifted. agents/, commands/, scripts/, skills/ and CLAUDE.md each existed twice, and agents alone had 40+ files out of sync (account1 kept the `model: sonnet` frontmatter and account2 had it stripped).
6. Every session injected descriptions for 42 agents and 73 skills. More than a dozen of those experts (kafka, mongodb, webpack and the like) and 12 overlapping frontend "taste" skills had nothing to do with what I actually work on, a Python/CV course and trading tooling, so they just burned context.

## Investigation timeline, the key hops

```bash
# hook input format: the log answers it outright
tail ~/.claude/logs/hook-debug.log
# JSON keys: ['session_id', ..., 'tool_input', 'tool_response', ...]  ← stdin JSON
```

A claude-code-guide subagent then checked the official docs, and `CLAUDE_TOOL_INPUT` really isn't among the environment variables a hook gets, so input comes only from stdin. That settled what to do with both guard hooks.

```bash
# Dead hooks: don't guess, read the execution stats
cat ~/.claudekit/logs/hook-stats.json   # only 4 hooks have records, 9 never appear

# Split brain: compare mtimes
stat -f "%Sm %N" ~/.claude.json ~/.claude/.claude.json
# Jun 25 ... ~/.claude.json          ← IDE / bare launches still write this one
# Jul  7 ... ~/.claude/.claude.json  ← alias sessions write this one
```

The keys finding was first misread as "the migration never finished". Reading `dot_zshrc.tmpl:200` made it clear that this is what the 6-29 approach does by design, because an inline decrypt writes plaintext into the target file.

## Candidate options for sharing config across the two accounts

### Option A: symlink account2 back to account1

This replaces `~/.claude-account2/{agents,commands,scripts,skills,CLAUDE.md,RTK.md}` with symlinks pointing at `~/.claude/` and keeps each settings.json separate. One edit shows up on both sides with nothing to maintain, and the skills directory already had a precedent, a symlink pointing at `~/.agents/skills`. The cost is that account2 can't customize any of these on its own, which it never did anyway.

### Option B: put both directory trees under chezmoi templates

It would be versioned and portable across machines. But every edit would need a `chezmoi apply`, the differences between accounts would need template variables, and that's a lot to maintain. [[2026-06-29-chezmoi-platform-template-breaks-decryption]] had already shown that template complexity has a real cost.

### Option C: keep the copies, sync them by hand once now

This is the least work, but they had already drifted once and they'd drift again.

## Decision

I went with option A, symlinks, since B cost too much to maintain and the drift in front of me had already ruled out C. Claude confirmed the remaining decisions with me through AskUserQuestion:

- Subagent model `CLAUDE_CODE_SUBAGENT_MODEL: haiku → sonnet`. The docs confirm that this environment variable takes priority over an agent's `model:` frontmatter, so once it's set every subagent runs on sonnet, and keeping haiku for a few agents isn't possible.
- The 9 dead claudekit hooks get deleted outright, and quality checking moves to running `/validate-and-fix` by hand.
- Agents and skills are archived, and no source file is deleted. Agents went 36 → 18 (moved to `~/.claude/agents-archive/`) and skill entries 24 → 12 (only the symlinks go, the sources are all in `~/.agents/skills/`).
- The guard hooks are rewritten. `.env` protection becomes a declarative deny rule (`Read/Edit/Write(**/.env*)`), and the `rm -rf` guard becomes `~/.claude/scripts/hooks_guard_rm.py`, which reads stdin. Its regexes are the same as before, and each one was checked against a hand-built stdin JSON payload.
- To fix the split state, a new `~/.zshenv` sets `export CLAUDE_CONFIG_DIR="$HOME/.claude"` globally, the aliases override it as before, and the old `~/.claude.json` is renamed to `.pre-unify.bak`.
- Keys now render into a separate `~/.secrets.sh` (0600, and the filename happens to match Claude Code's default protection pattern), so `.zshrc` has a single `source` line. `.zshrc` itself is chmod 600.

## Config resolution after the change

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

## Wrong turns

Partway through, the permission classifier (the check that decides whether an action may run) stopped Claude. It classed rewriting settings.json and creating `~/.zshenv` as self-modification and persistent changes, and its reasoning quoted my own words, "I will tell you what to do", so my approving the plan didn't count for those two steps. Claude then got my authorization item by item through AskUserQuestion, retried, and it went straight through. So when a change touches Claude's own config or a shell profile, it's better to settle authorization up front than to run into it halfway.

The filename `encrypted_secrets.sh.age` matches the default protection pattern, so the rename and `chezmoi apply ~/.secrets.sh` were two commands Claude couldn't touch and had to leave for me to run by hand. The protection was working as intended, so it wasn't worked around.

Files like `~/.claude/settings.json` are themselves managed by chezmoi (confirmed with `chezmoi managed`), so every edit has to be pushed back with `chezmoi re-add` or the next `chezmoi apply` reverts it, which is a variant of [[merge-old-config-before-templating]]. `.zshrc` is the exception. It's rendered from a template, so it must never be re-added and can only be changed through `dot_zshrc.tmpl`.

## Not done (YAGNI)

account3 (`~/.claude-account3`) was left alone, and its copy of the same duplication problem waits for next time.

There was no full `chezmoi apply` either, because the source templates still held a batch of unapplied changes that had nothing to do with this work (eza icons, an fzf section reshuffle), and pulling them in would have gone past the scope.

The three keys haven't been rotated, and that part is mine to do. They sat in a 644 file for a while, so reissuing them is still advisable, and like after the 6-29 pass, that risk is still open.

I also don't have anything that auto-loads archived agents per project. If I need one, I'll move it back.

## Lessons and tricks

Both guard hooks here were installed and never ran, and a dead hook that silently exits 0 looks exactly like a normal pass. The reliable ways to check are the execution log or stats (`hook-stats.json`, the debug log), or feeding the hook a hand-built stdin JSON. It's the same shape of problem as [[config-on-disk-is-not-config-in-effect]].

Claude Code hooks only receive input as stdin JSON, and there is no `CLAUDE_TOOL_INPUT` environment variable. Next time I write a hook I'll look at what the debug log actually receives first, which is safer than reciting the docs from memory.

If a declarative rule (permissions deny) is enough, don't write a hook. It's one less process and one less thing that can be installed and never run.

For config shared between accounts, separate settings plus symlinked content is the cheapest split to maintain.

## Related

- [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]] — this pass revised how it lands (inline decrypt → a separate 0600 file)
- [[2026-06-29-chezmoi-platform-template-breaks-decryption]]
- [[chezmoi]] [[age]] [[MCP]]
- [[config-on-disk-is-not-config-in-effect]]
- [[verify-hooks-fire-before-trusting-them]]
