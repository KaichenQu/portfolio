---
type: case-debug
date: 2026-07-07
tags: [debug, infra, shell, cron, macos]
aliases: [定时任务没跑, 脚本悄悄挂了, crontab 不执行, cron 读不到钥匙串, 保活失效]
status: solved
---
# Cron 看似没触发，实际是脚本静默退出

我有个保活脚本，按时间表拉起 headless Claude 会话，看上去却好几天没跑了。哪里都没报错，tmux 里也看不到会话，第一反应是负责定时的 cron 没在跑。

其实 cron 一直准点触发，是脚本刚启动就悄悄退出了。脚本开头有一步要从 macOS 钥匙串里读凭据，这一步在 cron 下会失败，而脚本又设成了只要有命令失败就整个退出，报错也没写到磁盘上，所以什么痕迹都没有。修法是允许这一步失败，不再拖垮整个脚本，同时把所有报错都写进日志。

## 现象

定时任务每天跑四次：

```
0 6,11,16,21 * * * /Users/kelsonqu/bin/cc-ping.sh
```

从 2026-06-20 晚上起，每到点都一样，脚本刚启动就退出，也不留报错。

## 原因

我先怀疑的是 cron 本身，就去看了时间表和脚本的日志。记录还在，日志里每天 6、11、16、21 点也都有开始那一行，所以「没触发」是我的错觉。真正不对劲的在这一行后面：6-20 之前每轮都有开始、就绪、完成，从 6-20 21:00 之后每轮就只剩开始。

这样就知道该往哪里看了。开始之后的第一步是从钥匙串同步凭据，它成功、失败、没找到都会写日志，可这几行一条都没有，说明脚本就是在这一步里退出的。旧脚本没把报错写到磁盘，cron 又把邮件丢了，所以我什么都看不到。

脚本开头开了 `set -euo pipefail`，这一步里有这么一段：

```bash
result="$(security dump-keychain 2>/dev/null \
  | grep -oE '"Claude Code-credentials[^"]*"' \
  | ... | sort -t$'\t' -k1,1nr | head -n1)"
```

cron 下没有 GUI 安全会话，第一条命令访问不了钥匙串，会失败。就算能访问，grep 找不到匹配也会返回 1。开了 `pipefail` 以后，管道里有一环失败整条就算失败，赋值跟着失败，`set -e` 就让脚本退出了。这些全发生在启动 tmux 之前，所以会话根本没起来。

```mermaid
flowchart TB
  A["cron 触发脚本"] --> B["记录 start（唯一写出的一行）"]
  B --> C["sync_creds: security dump-keychain | grep ..."]
  C --> D["cron 下无法访问钥匙串<br/>管道返回非零（pipefail）"]
  D --> E["命令替换失败<br/>set -e 让脚本退出"]
  E --> F["stderr 进了 cron 邮件，随后丢弃<br/>脚本静默退出"]
  classDef bad fill:#c0392b,color:#fff
  class D,E bad
```

## 修复

改了三行：

```bash
# 第 11 行，靠近开头
exec 2>>"$LOG"
# 第 51 行，加在钥匙串管道末尾
|| true
# 第 74 行，调用同步凭据那一步的地方
sync_creds || log "WARN: ..."
```

第一行让所有报错写进日志，以后再失败就有记录了。第二行让凭据缺失的时候走警告分支，脚本不会崩。第三行靠的是这样调函数时，函数体内的 `set -e` 不生效，所以里面出错也不会再让脚本退出，Claude 会退回去用现有的凭据文件。

我没有直接去掉遇错即停的设置，因为后面操作 tmux 的部分还是要遇错即停。只有同步凭据这一步是尽力而为，所以我只在这里放宽。

改完以后，用跟 cron 一样的最小环境跑了一遍：

```bash
env -i HOME="$HOME" PATH="<PATH from crontab>" SHELL=/bin/bash ~/bin/cc-ping.sh
```

日志显示整条链路跑完了，退出码是 0。不过这次碰巧能访问钥匙串，测到的只是成功的分支。另一条分支用最小复现来测，把读钥匙串的命令换成必定失败的命令，脚本现在会写下警告，照常跑完退出。

## 经验

碰到「定时任务没触发」，先分清是调度根本没发生，还是脚本悄悄退出了。日志里有没有开始那一行，一眼就知道。日志该打在哪里见 [[zh/Techniques/log-placement|log-placement]]。

脚本设成遇错即停以后，命令替换里的管道能让整个脚本退出。再开了 `pipefail`，只要有一环返回非零就够了，连 grep 没匹配这种正常情况也算，这次就是这几样凑到一起出的问题。见 [[zh/Techniques/command-substitution-failure-kills-script-under-set-e|command-substitution-failure-kills-script-under-set-e]]。

cron 脚本要在第一行业务逻辑之前，先把报错引到日志里。以后我都会这么写，不然报错全进了 cron 邮件然后丢掉。

清空环境变量能模拟 cron，但模拟不了钥匙串不可用。macOS 的钥匙串权限跟着安全会话走，跟环境变量没关系，所以那条分支得单独做最小复现。

## 参考

- 脚本：`~/bin/cc-ping.sh`，同步凭据那一步是里面的函数 `sync_creds`
- 日志：`~/.cache/cc-ping.log`

## 相关

- [[zh/Glossary/pipefail|pipefail]]
- [[zh/Techniques/log-placement|log-placement]]
- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Techniques/command-substitution-failure-kills-script-under-set-e|command-substitution-failure-kills-script-under-set-e]]
