---
type: trick
date: 2026-07-07
tags: [shell, debug]
aliases: [脚本静默退出, grep 没匹配就挂了, set -e 坑, 没报错就停了]
---
# set -e 下命令替换失败会让脚本静默退出

有的 shell 脚本会设成出错就停，管道里任何一段失败也算出错。这样的脚本有时候会直接停掉，什么都不打印。用管道的输出给变量赋值的时候，管道里只要有一段失败，就会这样，哪怕这个失败没什么要紧。比如 `grep` 没找到匹配，也算失败。

解决办法是把允许失败的地方标出来。允许失败的管道，我在末尾加 `|| true`；允许失败的函数，就给它配上失败后执行的备用动作。

![搜索没有匹配，整条管道就算失败，脚本在给变量赋值的那一行退出。](../Diagrams/command-substitution-failure-kills-script-under-set-e.exit-propagation.svg)

## 原因

下面两行放在一起，就会出这个问题。第一行让任何命令一失败脚本就退出，管道里任何一段失败也算整条失败。第二行里 `a`、`b`、`c` 有一个失败，赋值就失败，脚本当场退出，也不打印报错。

```bash
set -euo pipefail
var="$(a | b | c)"
```

## 修法

```bash
result="$(security dump-keychain | grep -oE '...' | head -n1 || true)"
sync_creds || log "WARN: sync failed; continuing"
```

第二种写法有副作用，函数后面接了备用动作以后，函数体里的 `set -e` 也会跟着失效。

## 相关

- [[zh/Glossary/pipefail|pipefail]]
- [[zh/Cases/Debug/2026-07-07-cron-job-appears-untriggered-script-died-silently|2026-07-07-cron-job-appears-untriggered-script-died-silently]]
