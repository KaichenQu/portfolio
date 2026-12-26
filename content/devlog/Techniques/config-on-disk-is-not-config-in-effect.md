---
type: trick
date: 2026-06-22
tags: [debug, config]
aliases: [config file ignored silently, edited config nothing happens, wrong config path, MCP json has no effect]
---
# Config that "looks right" isn't config that's "being read"

When I hand-write a config file, I check which path and field names the tool actually reads before I check the format of what's in it. A file with valid JSON and the right field names can still sit at the wrong path. The tool won't report an error then, it just quietly does nothing, and that's harder to spot than a format mistake.

If the tool has its own command for adding an entry, I'd use that to generate the config, because it knows where the current version expects it. For an MCP server in Claude Code that command is:

```bash
claude mcp add <name> --scope user -- <command>
```

![A config file can be valid and still have no effect, because the tool reads a different path or field.](../Diagrams/config-on-disk-is-not-config-in-effect.read-location.svg)

## Related

- [[2026-06-22-tradingview-mcp-not-registering]]
- [[MCP]]
