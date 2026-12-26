---
type: case-debug
date: 2026-07-07
tags: [debug, infra, shell, cron, macos]
aliases: [定时任务没跑, 脚本悄悄挂了, crontab 不执行, cron 读不到钥匙串, 保活失效]
status: solved
---
# Cron 看似没触发，实际是脚本静默退出

## 现象

`~/bin/cc-ping.sh` 是我的保活脚本，按时间表拉起 headless Claude 会话。问题是它「好几天没触发」了，哪里都没报错，tmux 里也看不到会话，第一反应是 cron 没跑。

其实 cron 一直在跑，是脚本刚启动就悄悄退出了。脚本里读钥匙串的那条管道在 cron 环境下必定返回非零，`set -e` 就让整个脚本退出了，而 stderr 又没写盘，所以什么痕迹都没有。

## 复现

macOS 上的 crontab 配置如下：

```
0 6,11,16,21 * * * /Users/kelsonqu/bin/cc-ping.sh
```

从 2026-06-20 晚上起，每到点就能复现，脚本刚启动就退出，也不留报错。

## 排查过程

1. 我先怀疑的是 cron 本身，看了这两样：

   ```bash
   crontab -l
   tail -60 ~/.cache/cc-ping.log
   ```

   crontab 记录还在，日志里每天 6、11、16、21 点也都有 `===== start session=... =====`，所以 cron 一直在触发，「没触发」是我的错觉。真正不对劲的是 start 后面的内容，6-20 之前每轮都有完整的 start → ready → done，从 6-20 `21:00` 之后每轮就只剩 start 行，后面的全没了。

2. 接下来缩小退出的区间。start 之后最先必定打日志的地方在 `sync_creds` 里，它成功、失败、没找到这三个分支都会调 `log`，再往下的 `dump_screen "after-launch"` 也会无条件追加日志。两处都没出现，说明脚本在 `sync_creds` 里就退出了。旧脚本没把 stderr 落盘，cron 又把邮件丢了，所以我什么报错都看不到。

3. 然后我去读 `sync_creds`。脚本开头开了 `set -euo pipefail`，函数里有这一段：

   ```bash
   result="$(security dump-keychain 2>/dev/null \
     | grep -oE '"Claude Code-credentials[^"]*"' \
     | ... | sort -t$'\t' -k1,1nr | head -n1)"
   ```

   cron 下没有 GUI 安全会话，`security dump-keychain` 访问不了钥匙串，会失败。就算能访问，`grep` 找不到匹配也会返回 1。开了 `pipefail` 以后，管道里有一环失败整条就返回非零，于是命令替换赋值跟着失败，`set -e` 直接退出脚本。这些全发生在 `tmux new-session` 之前，所以会话根本没起来。

4. 改完（见下面的「修复」）要验证，先查语法，再用跟 cron 一样的最小环境跑一遍：

   ```bash
   bash -n ~/bin/cc-ping.sh
   env -i HOME="$HOME" PATH="<PATH from crontab>" SHELL=/bin/bash ~/bin/cc-ping.sh
   ```

   日志显示整条链路跑完了，退出码 0：

   ```
   [2026-07-07T13:33:12] ===== start session=cc-ping-1783456392 =====
   [2026-07-07T13:33:12] synced freshest keychain credential (exp=...) -> ~/.claude/.credentials.json
   [2026-07-07T13:33:27] claude is ready, sending message
   [2026-07-07T13:33:45] ===== done =====
   ```

5. 钥匙串完全不可用的分支得单独测，因为第 4 步跑的时候碰巧能访问钥匙串，`env -i` 清掉的只是环境变量，GUI 安全会话还在，测到的是成功分支。用最小复现把 `security` 换成 `false`，确认在 `set -euo pipefail` 下脚本现在会走 WARN 分支，照常跑完退出。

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

## 根因

在 `set -euo pipefail` 下，cron 环境里 `sync_creds` 的钥匙串管道必定返回非零，要么是没有 GUI 会话导致 `security` 失败，要么是 `grep` 没匹配。命令替换赋值一失败就触发 `set -e`，脚本还没启动 tmux 就退出了。stderr 一直没写盘，所以表面上看就像「cron 没触发」。

## 修复

`~/bin/cc-ping.sh` 改了 3 处：

- `cc-ping.sh:11` 加上 `exec 2>>"$LOG"`，让所有 stderr 写进日志，以后再失败就有记录了。
- `cc-ping.sh:51` 在钥匙串管道末尾加 `|| true`，这样凭据缺失时走 WARN 分支，脚本不会崩。
- `cc-ping.sh:74` 改成 `sync_creds || log "WARN: ..."`。用 `||` 调函数的时候，函数体内的 `set -e` 不生效，所以内部出错也不会再让脚本退出，Claude 回退去用现有的凭据文件。

我没有直接去掉 `set -euo pipefail`，因为后面的 tmux 和 send-keys 还是要遇错即停。只有尽力同步凭据这一段需要容错，所以我只在这里放宽。

## 经验

再碰到「定时任务没触发」，我会先分清是调度根本没发生，还是脚本悄悄退出了，看日志里有没有 start 标记一眼就知道。日志该打在哪里见 [[zh/Techniques/log-placement|log-placement]]。

这次出问题是因为脚本同时用上了 `set -e`、命令替换和 `pipefail`。在 `var="$(a | b)"` 里只要有一环返回非零脚本就会退出，连 `grep` 没匹配返回 1 这种正常情况也算。见 [[zh/Techniques/command-substitution-failure-kills-script-under-set-e|command-substitution-failure-kills-script-under-set-e]]。

以后写 cron 脚本，我会在第一行业务逻辑之前先加 `exec 2>>"$LOG"`，不然报错全进了 cron 邮件然后丢掉。

模拟 cron 环境可以用 `env -i HOME=... PATH=<PATH from crontab>`，不过 macOS 钥匙串权限跟着安全会话走，跟环境变量没关系，所以 `env -i` 模拟不了「钥匙串不可用」，那条分支得单独做最小复现。

## 相关

- [[zh/Glossary/pipefail|pipefail]]
- [[zh/Techniques/log-placement|log-placement]]
- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Techniques/command-substitution-failure-kills-script-under-set-e|command-substitution-failure-kills-script-under-set-e]]
