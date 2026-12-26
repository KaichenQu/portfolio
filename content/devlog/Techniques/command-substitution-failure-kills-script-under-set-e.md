---
type: trick
date: 2026-07-07
tags: [shell, debug]
aliases: [set -e kills script, script exits with no error, grep no match aborts script, pipefail silent exit]
---
# Command substitution failure kills the script silently under set -e

Under `set -euo pipefail`, if any stage inside `var="$(a | b | c)"` returns non-zero, the assignment fails and the whole script exits immediately without printing any error message, even in the normal case of `grep` returning 1 on no match. So I append `|| true` to a pipeline that's allowed to fail, and I call a function that's allowed to fail as `f || <fallback>`, which also happens to disable `set -e` inside that function's body.

![A grep no-match makes the substitution fail under pipefail, so set -e exits at the assignment.](../Diagrams/command-substitution-failure-kills-script-under-set-e.exit-propagation.svg)

```bash
result="$(security dump-keychain | grep -oE '...' | head -n1 || true)"
sync_creds || log "WARN: sync failed; continuing"
```

## Related
- [[pipefail]]
- [[2026-07-07-cron-job-appears-untriggered-script-died-silently]]
