---
type: trick
date: 2026-09-05
tags: [infra, security, ssh, fail2ban]
aliases: [SSH 暴力破解封 IP, 封禁时间越来越长, 指数递增封禁, 惯犯 IP 加重处罚]
---
# fail2ban 的递增封禁公式

fail2ban 配上 `bantime.increment` 和 `bantime.formula` 里的 Python 表达式，就可以让同一个 IP 每次再来时封得更久。`ban.Count` 是这个 IP 此前被封的次数，`ban.Time` 是基础 `bantime`，`bantime.maxtime` 管上限。下面这套写法前两次按基础时长，从第 3 次起指数增长：

![前两次封禁各一小时，之后升至 8、16 和 32 小时，最终达到 30 天上限。](../Diagrams/fail2ban-escalating-ban-formula.ban-duration.svg)

```ini
[DEFAULT]
bantime  = 1h
bantime.increment = true
bantime.maxtime = 30d
bantime.formula = ban.Time * (1 if ban.Count < 2 else 2 ** min(ban.Count + 1, 20))
```

对应的封禁时长：

| 第几次封禁 | `ban.Count` | 时长 |
|---|---|---|
| 1 | 0 | 1 h |
| 2 | 1 | 1 h |
| 3 | 2 | 8 h |
| 4 | 3 | 16 h |
| 5 | 4 | 32 h |
| n | n-1 | 2^n h，从第 10 次起封顶 30 d |

有两道上限，所以 `ban.Count` 再大结果也有界，`min(..., 20)` 限指数，`bantime.maxtime` 限乘积。计数别重置，也别取模，它只是 fail2ban 的 sqlite 库里每个 IP 存的一个小整数，重置等于让反复来犯的 IP 重新从短封禁开始。

`dbpurgeage` 默认 1 天，过期就清空 IP 历史，再来又从第 1 次算，所以想让递增封禁跨过安静期，得把这项调高。它是 daemon（后台常驻进程）级的配置，不是 `jail.local` 里的分服务配置，写在 `jail.local` 的 `[DEFAULT]` 下会被静默忽略，`fail2ban-client -d` 照样打 `dbpurgeage 1d`。要写进 `/etc/fail2ban/fail2ban.local`：

```ini
[Definition]
dbpurgeage = 60d
```

`systemctl restart fail2ban` 不会丢封禁历史，启动日志里能看到 `Restore Ban`。

想确认 daemon 实际会加载什么，直接导出解析后的配置，这条命令只读文件，不用 sudo，daemon 也不用起着：

```bash
fail2ban-client -d | grep -E "formula|maxtime|increment|purgeage"
```

在 v1.0.2 上，就算公式已经生效，`sudo fail2ban-client get sshd bantime.formula` 也会打 `None`，所以拿它验不准。重启之后，要用到 socket 的 `fail2ban-client` 查询得稍等两三秒再跑：`sudo systemctl restart fail2ban && sleep 3 && sudo fail2ban-client status sshd`。

## 相关

- [[zh/Cheatsheets/process-network|process-network]]
- [[zh/Glossary/SSH|SSH]]
