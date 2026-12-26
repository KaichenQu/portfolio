---
type: case-debug
date: 2026-10-26
tags: [debug, backend, infra, auth, python, tradingview]
aliases: [分时数据不更新, token 过期没续, 5 分钟线拉不到, 行情一直 pending, 只有日线正常]
status: open
---
# TradingView 日内快照卡在 SNAPSHOT_PENDING

KairoTrade 的日内行情（5 分钟线和 1 小时线）是从 TradingView 拉的。10/26 这些序列全部停更，卡在 `SNAPSHOT_PENDING`，也就是还没拿到可用快照时显示的状态，日线却一直是好的。

原因是访问 TradingView 用的 token 只有约 4 小时有效期，又没有任何逻辑给它续期，过期以后日内数据就拉不到了。现在负责跟 TradingView 通信的服务会在 token 到期前 10 分钟，从登录会话里换个新的。不过这个案例还没结，10/29 这个服务拉历史行情又开始失败，第二次故障的原因还没查清。

## 现象

| 日期 | 卡在 `SNAPSHOT_PENDING` | 仍然正常 |
| --- | --- | --- |
| 10/25 | 只有期货代码 `MNQ1!`，所有周期 | Yahoo 的 `MNQ=F` |
| 10/26 | NVDA、`MNQ1!`、`MES1!`，5m 和 1h | 日线 |

到 10/26，TradingView 这条路径上的日内序列已经全部受影响，股票和期货都在里面。

有没有刻意复现过，记录里没写。不过规律从 token 的有效期就能推出来，设完 token 约 4 小时后，所有日内序列会在同一时刻停更，一直停到有人换上新 token。

## 根因

第一次猜错了。10/25 晚上只有一个期货代码卡住，Yahoo 那边的数据又是正常的，说明行情本身没断，问题出在 TradingView 这条路径上。当晚记下的猜测是 TradingView 订阅过期，下一步该去看服务的日志，那次会话没看。

到第二天下午，股票和期货、所有日内周期一起失效，说明问题在整条日内路径共用的东西上。在 agent 会话里读日志，报的是没有权限，留给我的备注是改从普通终端去看。当天晚上会话确认，共用的那样东西就是 token。到底是哪条日志、还是解出来的哪个过期时间坐实了这一点，记录里没写。

这个 token 是 [[zh/Glossary/JWT|JWT]]，带签名，过期时间就写在它自己里面。服务手里只有固定的 token，没有任何更换的步骤。日线不靠这个 token，所以日内序列全停的时候，日线还能照常出数据。

![token 有效期约四小时，提前十分钟换新，日内请求就不会断。](../../Diagrams/2026-10-26-tradingview-intraday-snapshots-stuck-pending.refresh-timeline.svg)

## 修复

这个服务是个 Python 小程序，挨着主服务跑，替它跟 TradingView 通信。现在它用 TradingView 的登录会话打开图表页面，从页面里取出新 token。这一步在后台跑，赶在当前 token 到期前 10 分钟，不用再手工填。token 最初是怎么拿到的，写在[[zh/Cases/Debug/2026-07-08-tradingview-auth-token-no-longer-a-cookie|七月那篇]]里。

服务还有个接口，直接报当前 token 从哪来、什么时候到期，所以部署后核对不用登服务器：

```
/token          source: sessionid, valid, expires 2026-10-27T06:48Z
MES1! 5m        asOf 2026-10-27T02:20Z
NVDA 5m         asOf 2026-10-26T19:55Z
```

有个问题留了下来。部署时跳过了安装依赖那一步，因为服务器跑的是 Python 3.10，而项目钉住的 pandas 版本要求 3.11，下次加依赖之前得先解决。

## 第二次故障

三天后，存 K 线的新存储（放在 Redis 里）一直空着，顺着查下去又回到了同一个服务。

| 10/29 时间（UTC） | 观察 |
| --- | --- |
| 01:06:53 | 旧行情路径最后一次成功调用这个服务 |
| 10:55 | 一次部署 |
| 11:00-11:28 | `MES1!` 5m 仍停在 01:06 那份 300 根 K 线的快照，新存储没有更新时间 |
| 12:00:55 | NVDA 日线回退到 Yahoo，说明拉历史行情失败了 |
| 12:40 | 又一次部署，新存储仍然是空的 |

能确认的是，这个服务对历史行情的请求在返回失败。至于是不是 10:55 部署之前就开始了，现有数据看不出来。可能的诱因是那次部署后的冷启动，会发出约 32 个请求，每个拉 600-1000 根 K 线。

12:40 那次部署没有修这个服务，它缩短的是服务恢复之后的空窗期：

| 改了什么 | 现在的行为 |
| --- | --- |
| 新存储里不出声的返回 | 记下原因 |
| 空结果 | 不再缓存 1 小时 |
| 拉取失败 | 5 分钟内重试 |
| 请求超时 | 从 12 s 放宽到 20 s |

空结果的缓存要取消，因为服务恢复以后，它最多还会再挂一小时。

还有两件事没查完。服务器上从 01:00 起的日志，还得翻一遍 token 和历史行情相关的报错。TradingView 的登录会话本身有没有过期，也没人回答，会话要是过期了，刷新也会跟着停，因为每个新 token 都从它来。另外八个期货代码，也得等服务恢复后再验。

## 经验

某条路径上的序列全挂了、另一条路径还能正常给出同样的标的，就先查挂掉那条路径共用的东西，比如凭据。这次先猜的是订阅，其实根子在 token 自己的有效期上。

会过期的 token，必须有人在到期前续上。做法是保留寿命更长的那个凭据，这里是登录会话，定时从它换出短期 token，并且留点余量。凭据的状态也值得让服务自己报出来，这次部署后核对，发个普通请求就够了。

掩盖失败的兜底会把故障拖长。这次新存储返回空的时候不记日志，还把空结果缓存了一小时。每个不出声的返回都该记下原因，如果某个结果可能只代表「数据源此刻挂了」，就别缓存它。

## 参考

- token 续期：PR #109，合并为 `162ea9a`；设置项 `TV_TOKEN`、`TV_SESSIONID`、`TV_SESSIONID_SIGN`
- K 线存储的改动：PR #153，部署版本 `a8c0808`
- 服务的接口：`/token` 看 token 状态，`/history` 拉 K 线
- 服务的日志：`journalctl -u tvfeed`
- Python 版本冲突：`requirements.txt` 里的 `pandas==3.0.6`
- 还没验的期货：ES、NQ、RTY、M2K、YM、MYM、CL、GC

## 相关

- [[zh/Cases/Debug/2026-07-08-tradingview-auth-token-no-longer-a-cookie|2026-07-08-tradingview-auth-token-no-longer-a-cookie]]
- [[zh/Cases/Design/2026-10-24-yahoo-request-budget-and-daily-bar-store|2026-10-24-yahoo-request-budget-and-daily-bar-store]]
- [[zh/Techniques/log-placement|log-placement]]
- [[zh/Glossary/JWT|JWT]] · [[zh/Glossary/TTL|TTL]] · [[zh/Glossary/SSH|SSH]] · [[zh/Glossary/PR|PR]]
