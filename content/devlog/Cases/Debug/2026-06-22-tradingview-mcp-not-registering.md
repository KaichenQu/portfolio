---
type: case-debug
date: 2026-06-22
tags: [debug, mcp, claude-code]
aliases: [MCP server not showing up, added MCP but invisible, wrong mcpServers config file, mcp.json ignored by Claude]
status: solved
publish: true
---
# tradingview MCP server configured but absent from /mcp

I was wiring a local tradingview MCP server (`~/mcp-servers/tradingview-mcp`) into Claude Code. The config went into `~/.claude/.mcp.json` by hand, and after a session restart `/mcp` listed six servers, several claude.ai connectors plus `claude_design` and `computer-use`, but no `tradingview` and no error.

It turned out Claude Code never reads the hand-written file. Global MCP config lives in `.claude.json` under `CLAUDE_CONFIG_DIR`, and registering with `claude1 mcp add` fixed it.

![The TradingView MCP entry stayed invisible in the hand-written file, but user-scope registration wrote to the active account and the server appeared.](../../Diagrams/2026-06-22-tradingview-mcp-not-registering.config-read-path.svg)

## Symptom
The `/mcp` panel opens, and the built-in `claude_design` and `computer-use` both display normally. The newly added `tradingview` just doesn't appear, with no error.

## Reproduction
Write the `mcpServers.tradingview` config into `~/.claude/.mcp.json`, restart Claude Code, open `/mcp`, and the entry is missing every time.

## Investigation timeline

1. First the config file itself was ruled out. `cat ~/.claude/.mcp.json` showed valid JSON with a complete `mcpServers.tradingview` entry, and `command` and `args` were both correct, so the problem was somewhere else.

2. Then suspicion moved to whether Claude Code reads global MCP config from this path at all, so the next check was whether `~/.claude.json` had a top-level `mcpServers` field:
   ```bash
   python3 -c "
   import json
   d = json.load(open('/Users/kelsonqu/.claude.json'))
   print('mcpServers' in d, d.get('mcpServers'))
   "
   ```
   The output was `False None`, so there's no such key at the top level. `grep -o '"mcpServers"[^}]*}' ~/.claude.json` then turned up a pile of `"mcpServers": {}`, all empty and scattered under individual project entries. So global MCP config lives somewhere else, and Claude Code never reads `~/.claude/.mcp.json`.

3. Rather than keep guessing at file locations, the next step was the official command. `claude mcp list` failed, because in this shell `claude` is aliased to a reminder:
   ```
   claude is an alias for echo 'Use: claude1 or claude2'
   ```
   `claude1` and `claude2` correspond to `CLAUDE_CONFIG_DIR=~/.claude` and `~/.claude-account2`, two separate accounts. So the next run was `claude1 mcp list`:
   ```
   claude.ai Robinhood: ... ! Needs authentication
   claude.ai Google Drive: ... ! Needs authentication
   claude.ai Gmail: ... ! Needs authentication
   claude.ai Google Calendar: ... ! Needs authentication
   claude_design: ... ✔ Connected
   ```
   There was still no `tradingview`, which confirmed step 2. The server had never been registered, and the hand-written config file did nothing at all.

4. Finally came registration through the official path with `claude1 mcp add`:
   ```bash
   claude1 mcp add tradingview --scope user -- node /Users/kelsonqu/mcp-servers/tradingview-mcp/src/server.js
   ```
   The output was `File modified: /Users/kelsonqu/.claude/.claude.json`, which is the correct target, `.claude.json` under `CLAUDE_CONFIG_DIR` and not `.mcp.json`. `claude1 mcp list` now showed `tradingview: node ... - ✔ Connected`.

## Root cause
Claude Code stores global (user-scope) MCP server config in the top-level `mcpServers` field of `CLAUDE_CONFIG_DIR/.claude.json`, and `~/.claude/.mcp.json` isn't on its read path. A file hand-written to the wrong path raises no error and is never read, which looks exactly like having configured nothing, so neither `/mcp` nor the tool list gains anything.

## Fix
Re-register with `claude1 mcp add tradingview --scope user -- node /Users/kelsonqu/mcp-servers/tradingview-mcp/src/server.js` so the CLI writes to the correct `~/.claude/.claude.json`. Delete the dead `~/.claude/.mcp.json` so it doesn't look load-bearing later. The session also needs a restart after registering, because new tools only load into a fresh session's tool list.

## Lessons
I guessed a path and hand-wrote the config, and it looked right while never being read, without any error message. Next time I add or change global tool config I'll reach for the tool's own `add` or `register` command, which knows which file and which field the current version and scope actually use. See [[config-on-disk-is-not-config-in-effect]].

With multiple accounts or multiple `CLAUDE_CONFIG_DIR`s, I need to check which config the CLI itself points at first. Here `claude` is only an alias for a reminder and the usable binaries are `claude1` and `claude2`, so assuming plain `claude` works leaves you stuck at step one.

I'd chase a "config written but not in effect" problem the way I'd do [[binary-search-fault-localization]]. I'd rule out a malformed file, then a wrong read path, narrowing step by step, and not keep editing the file contents and retrying.

## Related
- [[MCP]]
- [[config-on-disk-is-not-config-in-effect]]
- [[binary-search-fault-localization]]
- [[systematic-troubleshooting]]
