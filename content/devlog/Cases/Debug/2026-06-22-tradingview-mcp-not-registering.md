---
type: case-debug
date: 2026-06-22
tags: [debug, mcp, claude-code]
aliases: [MCP server not showing up, added MCP but invisible, wrong mcpServers config file, mcp.json ignored by Claude]
status: solved
publish: true
---
# tradingview MCP server configured but absent from /mcp

I wanted Claude Code to use a TradingView server that runs on my own machine, so I wrote its entry into a config file by hand and restarted the session. The server never showed up in Claude Code's list of [[MCP]] servers, which are the outside tools it can call, and there was no error to go on.

The cause was the file I'd picked. Claude Code never reads `~/.claude/.mcp.json`, and it keeps the servers registered for a whole account in a different file. Registering the server with Claude Code's own command put the entry in the right place, and it connected.

![The hand-written entry was never read, and registering through the command wrote it to the active account's config, where the server appeared.](../../Diagrams/2026-06-22-tradingview-mcp-not-registering.config-read-path.svg)

## Symptom

After the restart the server panel opened normally and listed six servers, several claude.ai connectors plus two built-in ones. TradingView was missing every time, with no error.

## Cause

The first thing to rule out was the file's contents. It was valid JSON with a complete entry, and the command and arguments were both correct, so the problem was somewhere else.

The next question was whether Claude Code reads that path at all. Claude Code's other config file, `~/.claude.json`, had no server list at its top level, only empty ones scattered under individual projects, so the list for the whole account had to live somewhere else.

Then came the official command that lists registered servers. It didn't run at first, because on this machine `claude` is only an alias that prints a reminder to use one of two real commands, one for each of two accounts with separate config directories. Run for the right account, it showed the connectors and still no TradingView, so the server had never been registered.

Claude Code keeps account-wide servers in the top-level `mcpServers` field of `.claude.json`, inside that account's config directory. A file written to the wrong path raises no error and is never read, which looks exactly like having configured nothing.

## Fix

The fix was to register the server through the command and let it choose the file:

```bash
claude1 mcp add tradingview --scope user -- node /Users/kelsonqu/mcp-servers/tradingview-mcp/src/server.js
```

It printed which file it had changed, and the list then showed TradingView as connected.

```
File modified: /Users/kelsonqu/.claude/.claude.json
```

Two things go with it. The dead file has to be deleted so it doesn't look load-bearing later, and the session needs another restart, because new tools only load into a fresh session.

## Lessons

Add global tool config through the tool's own add or register command. I guessed a path and wrote the file by hand, and it looked right while never being read. The command knows which file and which field the current version uses. The general form of this is in [[config-on-disk-is-not-config-in-effect]].

With several accounts on one machine, check first which config the command line points at. Here the plain command was only a reminder, so assuming it works leaves you stuck at step one.

When a config is written but has no effect, narrow it down in order. I'd rule out a malformed file first and a wrong path second, and not keep editing the contents and retrying.

## References

- The file that is never read: `~/.claude/.mcp.json`
- The file that is: `.claude.json` under `CLAUDE_CONFIG_DIR`, here `~/.claude/.claude.json`
- The two accounts: `claude1` uses `~/.claude`, `claude2` uses `~/.claude-account2`
- Listing what is registered: `claude1 mcp list`, or `/mcp` inside a session

## Related

- [[MCP]]
- [[config-on-disk-is-not-config-in-effect]]
- [[binary-search-fault-localization]]
- [[systematic-troubleshooting]]
