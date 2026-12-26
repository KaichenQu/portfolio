---
type: trick
date: 2026-07-07
tags: [shell, debug]
aliases: [脚本静默退出, grep 没匹配就挂了, set -e 坑, 没报错就停了]
---
# set -e 下命令替换失败会让脚本静默退出

开了 `set -euo pipefail` 之后，`var="$(a | b | c)"` 里只要有一段返回非零，赋值就失败，脚本直接退出而且不打报错，哪怕只是 `grep` 没匹配而返回 1 这种正常情况。所以允许失败的管道，我会在末尾加 `|| true`，允许失败的函数就写成 `f || <fallback>`，不过这样同时会关掉函数体里的 `set -e`。

![启用 pipefail 时，grep 无匹配使命令替换失败，set -e 因此在赋值处退出。](../Diagrams/command-substitution-failure-kills-script-under-set-e.exit-propagation.svg)

```bash
result="$(security dump-keychain | grep -oE '...' | head -n1 || true)"
sync_creds || log "WARN: sync failed; continuing"
```

## 相关

- [[zh/Glossary/pipefail|pipefail]]
- [[zh/Cases/Debug/2026-07-07-cron-job-appears-untriggered-script-died-silently|2026-07-07-cron-job-appears-untriggered-script-died-silently]]
