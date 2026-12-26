---
type: trick
tags: [debug, hooks, agent]
aliases: [agent says cannot read file, sandbox blocked or hook blocked, guard log for denied tool, agent misreports denial reason]
---
# When an agent says it lacks permission, check the hook log first

When an agent tells me "I can't read this file" or "my runtime forbids reads," that sentence is its own paraphrase of some block message, with wording the model makes up on the spot. It often turns "a hook rule blocked me" into "the sandbox doesn't allow this" or "the container isn't mounted," and if I follow that I end up looking in a completely wrong direction.

![The guard log identifies the tool, input and rule behind a reported permission denial.](../Diagrams/check-hook-logs-when-an-agent-claims-no-permission.denial-evidence.svg)

So I don't guess from the wording. I go straight to the log of whatever did the blocking, which has `tool_name` and the full `tool_input`:

```bash
docker exec <container> sh -c 'tail -5 /data/kimi-guard.log'
```

With the raw record in hand, it's obvious at a glance which tool, which path, and which rule it hit. This depends on the guard actually logging, so I add an append-only log line while I'm writing the guard, which costs almost nothing. Without it, "blocked too aggressively" and "not blocked at all" look identical from the outside.

## Related
- [[2026-08-13-feishu-image-blocked-by-overbroad-guard]]
- [[verify-hooks-fire-before-trusting-them]]
- [[config-on-disk-is-not-config-in-effect]]
