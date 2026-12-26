---
type: case-debug
date: 2026-10-26
tags: [debug, backend, infra, auth, python, tradingview]
aliases: [分时数据不更新, token 过期没续, 5 分钟线拉不到, 行情一直 pending, 只有日线正常]
status: open
---
# TradingView 日内快照卡在 SNAPSHOT_PENDING

KairoTrade 上所有 TradingView 的日内序列（5m、1h）都卡在了 `SNAPSHOT_PENDING`，日线却一直是好的。`SNAPSHOT_PENDING` 就是序列还没拿到可用快照时的状态。

原因是 `TV_TOKEN` 是个有效期约 4 小时的 [[zh/Glossary/JWT|JWT]]，也就是带签名、自带过期时间字段 `exp` 的 token，可一直没有任何逻辑给它续期，过了这个点行情源（feed）就拉不到日内数据了。[[zh/Glossary/PR|PR]] #109 的修法是让 feed 的 sidecar 在 token 到期前 10 分钟，从 TradingView 登录会话里换个新的。sidecar 是挨着主服务跑的独立小服务，这里指 feed VM 上替 API 跟 TradingView 通信的 Python 服务。

这个案例还没结，10/29 sidecar 的 `/history` 调用又开始失败，第二次故障的原因还没查清。

token 最初是怎么拿到的，写在 [[zh/Cases/Debug/2026-07-08-tradingview-auth-token-no-longer-a-cookie|2026-07-08-tradingview-auth-token-no-longer-a-cookie]] 里，它已经不是浏览器 cookie 了。这篇从那之后讲起，也就是拿到手的 token 会过期。

## 现象

| 日期 | 现象 | 未受影响 |
| --- | --- | --- |
| 10/25 | `MNQ1!`（CME_MINI）：所有周期都是 `SNAPSHOT_PENDING` | Yahoo `MNQ=F` 正常 |
| 10/26 | NVDA、`MNQ1!`、`MES1!`，5m 和 1h：全为 `SNAPSHOT_PENDING` | 日线正常 |

10/26 受影响的是 TradingView 路径上的全部日内序列，股票和期货都在里面。

## 复现

源材料没记有没有刻意复现过。不过规律从 token 有效期就能推出来，设完 token 约 4 小时后，所有日内序列会在同一时刻停更，一直停到有人换上新 token。

## 排查经过

源材料记了每次会话看到的现象和结论，中间敲了什么命令没记。

1. 10/25 只看到一个期货根代码出问题，就是 `MNQ1!` pending。Yahoo 的 `MNQ=F` 是正常的，说明行情数据本身没断，问题出在 TradingView 这条路径上。当晚记下的猜测是 TradingView 订阅过期了，下一步打算查：

   ```bash
   journalctl -u tvfeed
   ```

   那次会话没跑这条命令。

2. 10/26 下午范围扩大了，NVDA 和 `MES1!` 在 5m 和 1h 上也都成了 pending，日线依旧正常。股票和期货、所有日内周期一起失效，说明问题在整条日内路径共用的某个环节上。

   在 agent 会话里去读 feed VM 日志，结果报错：

   ```
   Permission denied (publickey)
   ```

   留给我的备注是改从普通终端跑 `journalctl -u tvfeed`。

3. 10/26 晚上原因查清了，会话确认 `TV_TOKEN` 是个有效期约 4 小时的 JWT，一过期所有日内序列就掉成 `SNAPSHOT_PENDING`。到底是哪条日志、还是解出来的哪个 `exp` claim 坐实了这一点，源材料没写。

10/25 猜的是订阅问题，其实根子在 token 自己的有效期上。

## 根因

sidecar 是拿一个固定的 `TV_TOKEN` 做认证的，这个 JWT 约 4 小时就过期，而 sidecar 没有任何续期步骤。日线不靠这个 token（10/25 Yahoo 的 `MNQ=F` 正常），所以日内序列全停的时候，日线还能照常出数据。

![TV_TOKEN 有效期约四小时，提前十分钟刷新可避免日内请求进入 SNAPSHOT_PENDING。](../../Diagrams/2026-10-26-tradingview-intraday-snapshots-stuck-pending.refresh-timeline.svg)

## 修复

| 项目 | 值 |
| --- | --- |
| PR | #109（claude2），合并为 `162ea9a` |
| 改动 | sidecar 用 `TV_SESSIONID` + `TV_SESSIONID_SIGN` 请求 TradingView 的 `/chart/` 页面，从中取新 token |
| 刷新 | 后台定时运行，提前到当前 token 到期前 10 分钟 |
| 测试 | 129 个 Python 单元测试通过 |
| 部署 | `rsync` 到 feed VM |

`TV_SESSIONID` 和 `TV_SESSIONID_SIGN` 里存的是 TradingView 登录会话，跟七月那篇在浏览器里找到的 `sessionid` / `sessionid_sign` cookie 是对应的。现在 token 直接从会话派生出来，不用再手工填。

部署时跳过了 `pip` 那一步，因为 feed VM 跑的是 Python 3.10，而 `requirements.txt` 钉了 `pandas==3.0.6`，它要求 3.11。下次加依赖之前得先解决这个冲突。

部署后的检查结果：

```
/token          source: sessionid, valid, expires 2026-10-27T06:48Z
MES1! 5m        asOf 2026-10-27T02:20Z
NVDA 5m         asOf 2026-10-26T19:55Z
```

sidecar 的 `/token` 接口会直接报当前 token 从哪来、什么时候到期，所以核对的时候不用登 VM 的 shell。

## 10/29 第二次故障

三天后，新的 K 线存储一直空着，顺着查下去又回到了 sidecar。K 线就是 OHLC bar（开盘、最高、最低、收盘），K 线存储把这些 bar 存在 Redis 里。

| 时间（UTC） | 观察 |
| --- | --- |
| 01:06:53 | 旧行情路径最后一次成功调 sidecar |
| 10:55 | 部署 `524bbd7` |
| 11:00-11:28 | `MES1!` 5m 仍停在 01:06 那份 300 根 bar 快照；`ohlcv-series` 的 `updatedAt` 为空 |
| 12:00:55 | NVDA 1d 回退到 Yahoo，说明 sidecar 的 `/history` 失败了 |
| 12:40 | 部署 `a8c0808`（#153）；`ohlcv-series` 仍为空 |

源材料能确认的是 sidecar 的 `/history` 在向 API 返回失败，至于是不是 10:55 部署之前就开始失败了，现有数据看不出来。可能的诱因是部署后的冷启动会发出约 32 个请求，每个拉 600-1000 根 bar。

#153 没有修 sidecar，它缩短的是 sidecar 恢复之后的空窗期：

| #153 的改动 | 值 |
| --- | --- |
| K 线存储的静默返回 | 改为记录 `reason` |
| 空结果 | 取消 1 小时 negative cache |
| 拉取失败 | 5 分钟内重试 |
| sidecar 请求超时 | 12 s → 20 s |

negative cache（负缓存）是把「没有数据」这个结果也缓起来，免得下一个调用方再去问。可负缓存设成一小时的话，sidecar 恢复以后空答案最多还会再挂一小时。

还有个检查没跑，就是从 01:00 起翻 feed VM 日志，找 token 和 history 相关的报错：

```bash
ssh <feed-vm> "sudo journalctl -u tvfeed --since '2026-10-29 01:00' | grep -E 'No data returned|ERROR|Traceback|token|n_bars' | tail -80"
```

源材料还提出要确认 TradingView 的 session id 本身有没有过期，因为 #109 每次刷新的 token 都是从这个 session id 派生的，session 一过期刷新也就跟着停了。这个问题到现在没人回答。另外八个期货根代码（ES、NQ、RTY、M2K、YM、MYM、CL、GC）也得等 sidecar 恢复后再验。

## 经验与小技巧

下次碰到某条路径上的序列全挂了、另一条路径还能正常给出同样的标的，我会先查挂掉那条路径共用的东西，比如凭据，不急着去看单个标的或交易所。

带 `exp` 的 token 必须有人在到期前续上。做法是保留寿命更长的那个凭据（这里是登录会话），定时从它派生短期 token，并且在到期前留点余量。凭据状态也值得放到接口上，`/token` 直接返回来源、有效性和到期时间，上线后核验就只是发个普通请求。

这次 K 线存储返回空的时候不记日志，还把空答案缓了一小时，这种掩盖失败的兜底只会把故障拖长。每个静默返回都该记下原因，如果一个结果可能只代表「上游此刻挂了」，就别给它做负缓存。

## 相关笔记

- [[zh/Cases/Debug/2026-07-08-tradingview-auth-token-no-longer-a-cookie|2026-07-08-tradingview-auth-token-no-longer-a-cookie]]
- [[zh/Cases/Design/2026-10-24-yahoo-request-budget-and-daily-bar-store|2026-10-24-yahoo-request-budget-and-daily-bar-store]]
- [[zh/Techniques/log-placement|log-placement]]
- [[zh/Glossary/JWT|JWT]] · [[zh/Glossary/TTL|TTL]] · [[zh/Glossary/SSH|SSH]] · [[zh/Glossary/PR|PR]]
