---
type: trick
date: 2026-06-22
tags: [debug, config]
aliases: [config file ignored silently, edited config nothing happens, wrong config path, MCP json has no effect]
---
# Config that "looks right" isn't config that's "being read"

When I hand-write a config file, I check which path and field names the tool actually reads before I check the format of what's in it. A file with valid JSON and the right field names can still sit at the wrong path, and then the tool won't error, it just quietly does nothing, which is harder to spot than a format mistake. If the tool has its own `add`, `init` or `register` command, I'd use that to generate the config, because it knows where the current version expects it.

![Checking the path and field a tool actually reads explains why valid hand-written MCP JSON can have no effect.](../Diagrams/config-on-disk-is-not-config-in-effect.read-location.svg)

```bash
claude mcp add <name> --scope user -- <command>
```

## Related
- [[2026-06-22-tradingview-mcp-not-registering]]
- [[MCP]]
