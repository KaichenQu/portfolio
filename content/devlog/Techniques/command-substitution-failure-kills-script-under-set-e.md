---
type: trick
date: 2026-07-07
tags: [shell, debug]
aliases: [set -e kills script, script exits with no error, grep no match aborts script, pipefail silent exit]
---
# Command substitution failure kills the script silently under set -e

A shell script that's set to stop on any error, including a failure anywhere in a pipeline, can also stop without printing anything. It happens when a variable is filled from a pipeline and one stage of that pipeline fails, even in a harmless way. One example is `grep`, which reports failure when it simply finds no match.

The way out is to mark what is allowed to fail. I end such a pipeline with `|| true`, and I give a function that may fail a fallback to run instead.

![A search with no match makes the whole pipeline count as failed, so the script exits at the line that sets the variable.](../Diagrams/command-substitution-failure-kills-script-under-set-e.exit-propagation.svg)

## Cause

These two lines together are enough. The first makes any failed command end the script and any failed stage fail its whole pipeline. In the second, a failure in `a`, `b` or `c` makes the assignment itself fail, so the script exits right there with no error message.

```bash
set -euo pipefail
var="$(a | b | c)"
```

## Fix

```bash
result="$(security dump-keychain | grep -oE '...' | head -n1 || true)"
sync_creds || log "WARN: sync failed; continuing"
```

The second form has a side effect. Calling a function with a fallback also turns off `set -e` inside that function's body.

## Related

- [[pipefail]]
- [[2026-07-07-cron-job-appears-untriggered-script-died-silently]]
