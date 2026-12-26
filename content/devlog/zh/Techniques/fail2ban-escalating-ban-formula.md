---
type: trick
date: 2026-09-05
tags: [infra, security, ssh, fail2ban]
aliases: [SSH 暴力破解封 IP, 封禁时间越来越长, 指数递增封禁, 惯犯 IP 加重处罚]
---
# fail2ban 的递增封禁公式

fail2ban 这个工具可以把 IP 封上一段时间。同一个 IP 再来，它还可以一次比一次封得久，时长用自己写的公式来算。

这里的公式前两次都封 1 小时，从第 3 次起按指数涨，8 小时、16 小时、32 小时这样往上，最长 30 天。想让它跨过没人来试的安静期，还有一项设置要跟着改，因为 fail2ban 默认只记一天，过后就忘了这个 IP，再来又从第 1 次算起。

![前两次封禁各一小时，之后升至 8、16 和 32 小时，最终达到 30 天上限。](../Diagrams/fail2ban-escalating-ban-formula.ban-duration.svg)

## 公式

```ini
[DEFAULT]
bantime  = 1h
bantime.increment = true
bantime.maxtime = 30d
bantime.formula = ban.Time * (1 if ban.Count < 2 else 2 ** min(ban.Count + 1, 20))
```

公式是 Python 表达式，`ban.Time` 是基础时长，`ban.Count` 是这个 IP 以前封过几次：

| 第几次封禁 | `ban.Count` | 时长 |
|---|---|---|
| 1 | 0 | 1 h |
| 2 | 1 | 1 h |
| 3 | 2 | 8 h |
| 4 | 3 | 16 h |
| 5 | 4 | 32 h |
| n | n-1 | 2^n h，从第 10 次起封顶 30 d |

同一个 IP 来多少次，结果都不会没完没了地涨，因为有两道上限，一道限指数，一道限最后的时长。次数别清零，也别循环着算。它只是 fail2ban 数据库里每个 IP 存的一个小整数，清零等于让反复来犯的 IP 重新从短封禁开始。

## 封禁记录

fail2ban 记多久由 `dbpurgeage` 决定，默认一天，要调长的就是它。

容易踩坑的是写在哪里。它管的是整个后台进程，不是某一项服务的规则。跟上面的封禁设置一起写在 `jail.local` 的 `[DEFAULT]` 下，它不报错，也不生效。要写进 `/etc/fail2ban/fail2ban.local`：

```ini
[Definition]
dbpurgeage = 60d
```

重启 fail2ban 不会丢记录，启动日志里能看到它在恢复之前的封禁。

## 检查

下面这条命令打印后台进程会加载的设置。它只读文件，不用 sudo，后台进程没起来也能跑：

```bash
fail2ban-client -d | grep -E "formula|maxtime|increment|purgeage"
```

记录时长要是写错了文件，这里显示的还是一天。

直接去问正在跑的后台进程公式是什么，验不出来。v1.0.2 上就算公式已经生效，它也回 `None`。另外刚重启完要稍等一下，再向它查东西。

## 参考

- 会回 `None` 的查询：`sudo fail2ban-client get sshd bantime.formula`
- 重启、等一下再查：`sudo systemctl restart fail2ban && sleep 3 && sudo fail2ban-client status sshd`
- 启动日志里恢复封禁的那一行：`Restore Ban`
- 写错文件时检查命令打印的内容：`dbpurgeage 1d`

## 相关

- [[zh/Cheatsheets/process-network|process-network]]
- [[zh/Glossary/SSH|SSH]]
