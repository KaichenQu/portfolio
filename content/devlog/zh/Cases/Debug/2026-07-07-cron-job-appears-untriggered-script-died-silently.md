---
type: case-debug
date: 2026-07-07
tags: [debug, infra, shell, cron, macos]
aliases: [定时任务没跑, 脚本悄悄挂了, crontab 不执行, cron 读不到钥匙串, 保活失效]
status: solved
---
# Cron 看似没触发，实际是脚本静默退出

我有个保活脚本，会按时间表启动没有界面的 headless Claude 会话，可是看上去它已经好几天没跑了。到处都没有报错，tmux 里也看不到会话，所以我第一反应是负责定时的 cron 没在跑。

其实 cron 一直准点触发，是脚本刚启动就悄悄退出了。脚本开头有一步要从 macOS 钥匙串里读凭据，这一步在 cron 下会失败，而脚本又设成了只要有命令失败就整个退出，报错也没写到磁盘上，所以什么痕迹都没有。修法是让这一步就算失败了，脚本也接着往下跑，同时把所有报错都写进日志。

## 现象

定时任务每天跑四次：

```
0 6,11,16,21 * * * /Users/kelsonqu/bin/cc-ping.sh
```

从 2026-06-20 晚上起，每次到点都是同样的情况，脚本刚启动就退出，也没留下报错。

## 原因

我先怀疑的是 cron 本身，就去看了时间表和脚本的日志。时间表里那条任务还在，日志里每天 6、11、16、21 点也都有开始那一行，所以「没触发」是我的错觉。真正不对的是这一行后面的内容。6-20 之前，每轮都会记下开始、就绪和完成，从 6-20 21:00 之后，每轮就只剩开始了。

这样就知道该往哪里看了。开始之后的第一步是从钥匙串同步凭据，不管成功、失败还是没找到凭据，这一步都会写日志，可日志里一条都没有，说明脚本就是在这一步里退出的。旧脚本没把报错写到磁盘，cron 又把带着报错的邮件丢了，所以我什么都看不到。

脚本开头开了 `set -euo pipefail`，这一步里有这么一段：

```bash
result="$(security dump-keychain 2>/dev/null \
  | grep -oE '"Claude Code-credentials[^"]*"' \
  | ... | sort -t$'\t' -k1,1nr | head -n1)"
```

脚本由 cron 启动的时候没有 GUI 安全会话，所以第一条命令访问不了钥匙串，会失败。就算能访问，grep 找不到匹配也会返回 1。开了 `pipefail` 以后，管道里只要有一条命令失败，整条管道就算失败，给变量赋值也跟着失败，`set -e` 就让脚本退出了。这些都发生在启动 tmux 之前，所以会话根本没起来。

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

第一行让所有报错写进日志，以后再失败就有记录了。第二行让脚本在找不到凭据的时候只写警告，不会直接崩掉。第三行管用，是因为用这种写法调函数，函数体内的 `set -e` 就不生效了，里面出错也不会再让脚本退出，Claude 会改用已有的凭据文件。

我没有直接去掉遇错即停的设置，因为后面操作 tmux 的部分还是要遇错即停。只有同步凭据这一步失败了也不要紧，所以我只在这里放宽。

改完以后，用跟 cron 一样的最小环境跑了一遍：

```bash
env -i HOME="$HOME" PATH="<PATH from crontab>" SHELL=/bin/bash ~/bin/cc-ping.sh
```

日志显示脚本从头到尾都跑完了，退出码是 0。不过这次碰巧能访问钥匙串，所以只测到了读取成功的情况。读取失败的情况另外做了最小复现来测，把读钥匙串的命令换成必定失败的命令，脚本现在会写下警告，然后照常跑完退出。

## 经验

碰到「定时任务没触发」，先分清是到了时间根本没启动，还是启动以后脚本悄悄退出了，看一眼日志里有没有开始那一行就知道。日志该打在哪里见 [[zh/Techniques/log-placement|log-placement]]。

脚本设成遇错即停以后，命令替换里的管道一失败，整个脚本就可能退出。要是还开了 `pipefail`，管道里任何一条命令返回非零都算失败，连 grep 没找到匹配这种正常情况也算，这次就是这几样凑到一起出的问题。见 [[zh/Techniques/command-substitution-failure-kills-script-under-set-e|command-substitution-failure-kills-script-under-set-e]]。

写 cron 脚本，要在真正干活的第一行之前，先把报错引到日志里。以后我都会这么写，不然报错全都进了 cron 邮件，然后就丢了。

清空环境变量能模拟 cron，但模拟不出访问不了钥匙串的情况。在 macOS 上能不能访问钥匙串，看的是安全会话，跟环境变量没关系，所以这种情况得单独做最小复现。

## 参考

- 脚本：`~/bin/cc-ping.sh`，同步凭据那一步是里面的函数 `sync_creds`
- 日志：`~/.cache/cc-ping.log`

## 相关

- [[zh/Glossary/pipefail|pipefail]]
- [[zh/Techniques/log-placement|log-placement]]
- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Techniques/command-substitution-failure-kills-script-under-set-e|command-substitution-failure-kills-script-under-set-e]]
