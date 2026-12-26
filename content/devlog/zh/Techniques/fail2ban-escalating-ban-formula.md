---
type: trick
date: 2026-09-05
tags: [infra, security, ssh, fail2ban]
aliases: [SSH 暴力破解封 IP, 封禁时间越来越长, 指数递增封禁, 惯犯 IP 加重处罚]
---
# fail2ban 的递增封禁公式

fail2ban 这个工具可以把 IP 封上一段时间。同一个 IP 再来，它还可以一次比一次封得久，时长用自己写的公式来算。

按这里的公式，前两次都封 1 小时，从第 3 次起按指数往上涨，依次是 8 小时、16 小时、32 小时，最长 30 天。不过还有一项设置要跟着改，因为 fail2ban 默认只记一天，过后就忘了这个 IP，它要是隔一阵子再来，又会从第 1 次算起。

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

同一个 IP 不管来多少次，封禁时长都不会没完没了地涨，因为有两个上限，一个限制指数，一个限制最后的时长。封禁次数我不会清零，也不会让它涨到某个数又从头算。它在 fail2ban 的数据库里，只是给每个 IP 存的小整数，要是清零了，反复来试的 IP 又会从短封禁开始。

## 封禁记录

fail2ban 能记多久，由 `dbpurgeage` 决定，默认是一天，要调长的就是这项设置。

容易出错的是它该写在哪个文件里。这项设置管的是 fail2ban 的整个后台进程，不属于某个服务的规则，所以要是跟上面的封禁设置一起写在 `jail.local` 的 `[DEFAULT]` 下，它不会报错，也不会生效。它应该写在 `/etc/fail2ban/fail2ban.local` 里：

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

要是把记录时长写错了文件，这里显示的就还是一天。

直接向正在跑的后台进程查公式，看不出它有没有生效，因为在 v1.0.2 上，就算公式已经生效了，它返回的也是 `None`。另外，刚重启完要稍等一下，再去查别的。

## 参考

- 会回 `None` 的查询：`sudo fail2ban-client get sshd bantime.formula`
- 重启、等一下再查：`sudo systemctl restart fail2ban && sleep 3 && sudo fail2ban-client status sshd`
- 启动日志里恢复封禁的那一行：`Restore Ban`
- 写错文件时检查命令打印的内容：`dbpurgeage 1d`

## 相关

- [[zh/Cheatsheets/process-network|process-network]]
- [[zh/Glossary/SSH|SSH]]
