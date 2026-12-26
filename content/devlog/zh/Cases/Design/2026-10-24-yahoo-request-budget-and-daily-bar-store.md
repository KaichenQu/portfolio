---
type: case-design
date: 2026-10-24
tags: [design, backend, frontend, cache, redis, rate-limit]
aliases: [Yahoo 限流, 行情请求太多, 日线存 Redis, 小走势图合批请求, 公共数据共用缓存]
status: wip
---
# Yahoo 请求预算与日线库

KairoTrade 的服务端要向 Yahoo 拉两样东西，一样是 sparkline，就是列表里标的名旁边那条小价格线，另一样是日线。请求太密，Yahoo 就会回 HTTP 429（Too Many Requests）。sparkline 改动的初稿一乘出来，光日内 sparkline 一天就要调约 21,600 次。从 10/24 到 10/30，四次会话下来，给这些调用设了上限。

现在调 Yahoo 的只有定时任务，页面只读服务端手里已有的数据，看的人再多，流量也不会涨。sparkline 改成按批请求，降到了工作日约 1,250 次。日线存进 Redis，一次填满，之后每个工作日补一次。公共数据只存一份，所有用户共用。线上的缓存命中率没有测。

![页面共用一次批量请求来取小走势图，另一个任务把每天的价格并进长期保留的 Redis 存储。](../../Diagrams/2026-10-24-yahoo-request-budget-and-daily-bar-store.request-flow.svg)

## 做法

1. sparkline 按时段表成批拉。美东 04:00 到 20:00 每 2.5 分钟一个时段，其余时间每 15 分钟一个。每次请求带 20 个标的，每个时段最多 3 次请求，遇到 429 就停掉这个时段。浏览器这边，自选列表、滚动行情条和行情表原来各拉各的，现在共用一次请求，每 150 s 发一次。
2. 日线从 Redis 里的日线库读，里面有 180 个标的，每个约 370 天。第一次填的时候请求之间隔 2 s，遇到 429 停 15 分钟。之后每个工作日美东 20:30 有任务去拉最近 5 天，按日期合并进去。
3. 公共数据用同一套 key 存，所有用户查同一份数据，读的都是同一条。key 里带版本号，格式变了就写新条目，旧条目不会读错。私有数据的 key 带的是用户的哈希。公共路径就算没命中，也不去调上游。

```
public:<kind>:v<n>:<id>
```

10/29 又给期货和日线的 K 线加了类似的存储。数据来自 TradingView，拉失败的时候日线回退到 Yahoo。上线当天 TradingView 那边一直在报错，存储始终是空的，这次故障记在 [[zh/Cases/Debug/2026-10-26-tradingview-intraday-snapshots-stuck-pending|2026-10-26-tradingview-intraday-snapshots-stuck-pending]] 里。后面跟进的改动让每个静默返回都记下原因，空结果不再当成「没有数据」缓存 1 小时，拉取失败 5 分钟内重试。

## 结果

sparkline 的上限可以从时段表算出来。下面这笔账是推出来的，不是从源材料里抄的：

```
before:  52 symbols × 1 request  × 416 slots ≈ 21,600 requests/day
after:   ⌈52 / 20⌉ = 3 batches   × 416 slots ≈  1,250 requests/day
```

日线库的请求数其实比旧方案多，以前一天约 60 次，现在每个工作日 180 次。不过它覆盖 180 个标的，而且每次只拉 5 天，不用再拉两年。整个库占 2-3 MB。部署后 10 分钟查了两个标的，各有 250 根 bar。

途中还查出一处故障。一天的 sparkline 快照已经空了 13 小时，因为请求里有个参数 `includePrePost`，Yahoo 的 sparkline 接口见到它就回 400，去掉就好了。

## 选型

源材料只记了每处改动前后的状态，没留事前的方案清单。前后对照和决定因素是这些：

| 问题 | 之前 | 之后 | 决定因素 |
| --- | --- | --- | --- |
| 服务端怎么要 sparkline | 每时段每标的一次请求（初稿） | 每批 20 个，每时段最多 3 次 | 一天 ≈ 21,600 次对 ≈ 1,250 次 |
| 浏览器怎么拿 | 各组件单独请求 | 每 150 s 共用一次请求 | 一次请求够三个组件用 |
| 日线历史从哪来 | 每标的每 12 小时重拉两年 | Redis 日线库，填一次，每个工作日补 | 覆盖 180 个标的，每次只拉 5 天 |
| 取哪些第三方数据 | - | 只取条款允许的 | 见下一张表 |
| 共享数据怎么缓存 | - | 统一的 key 格式，静态测试把关 | 每条公共数据只存一份，共享 key 不混私有数据 |

在用的和候选的第三方数据源，条款也都查了一遍：

| 数据源 | 条款 | 结果 |
| --- | --- | --- |
| StockTwits | 没有书面许可或批准的 API，不准自动抓取 | 不取数据，只参考了画法和刷新频率 |
| Quiver | 禁止机器人访问，只限个人非商业使用 | 现有的抓取跟条款冲突，留给我定 |
| Rallies | 禁止爬取 | 10/29 连同它的模型排名一起移除 |
| ai4trade | 没有任何条款 | 没有授权，不启用 |

## 评审

共享缓存经两个代理交叉评审以后，改了几处。刷新后的日线快照可以修正历史，只有 404 才记成「没有数据」，过期的日内快照会标出来，12 行的自选列表遇到 429 只调 1 次，不再调 36 次。审计没发现私有数据进了公共 key，日志里也没有 prompt 文本和用户 id。

## 遗留事项

- 长日线快照要不要提前加载，还没定。
- 公共响应的缓存头和轮询频率没做。
- 主机上 Redis 怎么持久化、怎么驱逐数据，还没确认。
- 日线库没收全量 S&P 500，2.5 分钟的时段窗口也没缩到美东 09:30-16:00。

## 经验

请求预算要写成算式，标的数、批大小、每天的时段数都列上。这次初稿一乘出来，21,600 就摆在眼前了。

上游调用全收进调度器，页面只读它存下的结果。这样流量只跟着时段表走，访问的人多了也不会涨。

写抓取之前先看数据源的条款。这次四个数据源里有三个禁止自动访问。

「没有数据」只在很窄的条件下才缓存。空结果可能只是上游暂时挂了，所以现在空结果不缓存，只缓存 404。

每个 cache key 都带上版本号，格式一改就写新条目，旧数据不会读错。

## 参考

- sparkline 时段表和合批：PR #80、#84、#81，随 #85 发布；修复在 #87、#90、#95
- 日线库：issue #92，PR #94，随 #97 发布
- K 线存储：PR #139，跟进 #153，key 前缀 `ohlcv:v1:`
- 公共数据缓存：issue #196，PR #201 到 #204、#207、#208
- 浏览器共用的 store：`useIntradaySparks`，读 `/api/spark`
- Redis 还没跑的检查：`redis-cli CONFIG GET save`

## 相关

- [[zh/Cases/Debug/2026-10-26-tradingview-intraday-snapshots-stuck-pending|2026-10-26-tradingview-intraday-snapshots-stuck-pending]]
- [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Glossary/TTL|TTL]] · [[zh/Glossary/SPA|SPA]] · [[zh/Glossary/PR|PR]]
