---
type: case-debug
date: 2026-10-26
tags: [debug, backend, infra, auth, python, tradingview]
aliases: [分时数据不更新, token 过期没续, 5 分钟线拉不到, 行情一直 pending, 只有日线正常]
status: open
---
# TradingView 日内快照卡在 SNAPSHOT_PENDING

KairoTrade 的日内行情（5 分钟线和 1 小时线）是从 TradingView 拉的。10/26 这些行情全都不更新了，一直停在 `SNAPSHOT_PENDING`，也就是还没拿到可用快照时显示的状态，日线却一直是好的。

原因是访问 TradingView 用的 token 有效期只有约 4 小时，程序又不会自己去换新的，过期以后日内数据就拉不到了。现在，负责跟 TradingView 通信的那个服务会在 token 到期前 10 分钟，用登录会话换个新的。不过问题还没有完全解决，10/29 这个服务拉历史行情又开始失败，第二次故障的原因还没查清。

## 现象

| 日期 | 卡在 `SNAPSHOT_PENDING` | 仍然正常 |
| --- | --- | --- |
| 10/25 | 只有期货代码 `MNQ1!`，所有周期 | Yahoo 的 `MNQ=F` |
| 10/26 | NVDA、`MNQ1!`、`MES1!`，5m 和 1h | 日线 |

到 10/26，从 TradingView 拉的日内行情已经全部出了问题，股票和期货都一样。

记录里没写有没有专门复现过。不过知道了 token 的有效期，就能推出它会怎么坏。设好 token 约 4 小时以后，所有日内行情会同时停止更新，直到有人换上新的 token。

## 根因

一开始猜错了。10/25 晚上只有一个期货代码卡住，它在 Yahoo 那边的数据又是正常的，说明行情本身没断，只是从 TradingView 拉不到。当晚记下的猜测是 TradingView 的订阅过期了。接下来本该去看服务的日志，但那次会话没有看。

到第二天下午，股票和期货的所有日内周期都拉不到了，说明出问题的是它们共用的某样东西。在 agent 会话里读日志，报错说没有权限，所以给我留了备注，让我改用普通终端去看。当天晚上会话里确认了，它们共用的这样东西就是 token。至于是靠哪条日志，还是靠解出来的哪个过期时间确认的，记录里没写。

这个 token 是 [[zh/Glossary/JWT|JWT]]，带签名，过期时间就写在 token 里面。服务用的是事先填好的固定 token，没有哪一步会去换它。拉日线用不到这个 token，所以日内行情全停的时候，日线还是正常的。

![token 有效期约四小时，提前十分钟换新，日内请求就不会断。](../../Diagrams/2026-10-26-tradingview-intraday-snapshots-stuck-pending.refresh-timeline.svg)

## 修复

这个服务是个 Python 小程序，在主服务旁边单独跑，替它跟 TradingView 通信。现在它会用 TradingView 的登录会话打开图表页面，从页面里取出新的 token。这一步在后台自动跑，时间是当前 token 到期前 10 分钟，所以不用再手工填 token 了。token 最初是怎么拿到的，写在[[zh/Cases/Debug/2026-07-08-tradingview-auth-token-no-longer-a-cookie|七月那篇]]里。

服务还有个接口，能查到当前 token 是从哪来的、什么时候到期，所以部署完要检查 token，不用登录服务器：

```
/token          source: sessionid, valid, expires 2026-10-27T06:48Z
MES1! 5m        asOf 2026-10-27T02:20Z
NVDA 5m         asOf 2026-10-26T19:55Z
```

还有个问题没解决。服务器上跑的是 Python 3.10，而项目里固定的 pandas 版本要求 3.11，所以这次部署跳过了安装依赖那一步。下次要加依赖，得先把版本的问题解决掉。

## 第二次故障

三天后又出了问题。新做的 K 线存储（放在 Redis 里）一直是空的，顺着查下去，又查到了同一个服务上。

| 10/29 时间（UTC） | 观察 |
| --- | --- |
| 01:06:53 | 旧行情路径最后一次成功调用这个服务 |
| 10:55 | 一次部署 |
| 11:00-11:28 | `MES1!` 5m 仍停在 01:06 那份 300 根 K 线的快照，新存储没有更新时间 |
| 12:00:55 | NVDA 日线回退到 Yahoo，说明拉历史行情失败了 |
| 12:40 | 又一次部署，新存储仍然是空的 |

能确认的是，向这个服务请求历史行情，返回的是失败。至于 10:55 那次部署之前是不是就已经这样了，从现有的数据看不出来。有可能是那次部署引起的，因为部署后冷启动的时候，会发出约 32 个请求，每个都要拉 600-1000 根 K 线。

12:40 那次部署没有去修这个服务，改的是别的地方，让服务恢复以后，数据能早点补上：

| 改了什么 | 现在的行为 |
| --- | --- |
| 新存储返回空却不记日志 | 记下原因 |
| 空结果 | 不再缓存 1 小时 |
| 拉取失败 | 5 分钟内重试 |
| 请求超时 | 从 12 s 放宽到 20 s |

空结果不再缓存，是因为服务就算恢复了，缓存里的空结果最多还会再留一小时。

还有两件事没查完。一件是服务器上从 01:00 起的日志，还得翻一遍，看有没有跟 token 和历史行情相关的报错。另一件是 TradingView 的登录会话本身有没有过期，这个问题还没有人回答。每个新 token 都是用登录会话换来的，所以它要是过期了，token 也就没法再更新。另外八个期货代码，也要等服务恢复以后再验证。

## 经验

同样的股票和期货，从某个数据源全都拉不到，从另一个数据源却能正常拉到，就先查出问题的那边有什么东西是共用的，比如凭据。这次一开始猜的是订阅过期，其实是 token 自己的有效期到了。

token 会过期，就得有程序在到期之前把它换掉。做法是把有效期更长的那个凭据存下来，这里就是登录会话，然后定时用它去换短期的 token，并且留出一点提前量。最好也让服务能报出凭据的状态，这次部署完要检查，发个普通请求就够了。

兜底逻辑要是把失败藏起来，故障就会拖得更久。这次新存储返回空的时候不记日志，还把空结果缓存了一小时。以后凡是这样直接返回空的地方，都该把原因记下来。如果拿到空结果，可能只是因为数据源暂时挂了，就不要缓存它。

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
