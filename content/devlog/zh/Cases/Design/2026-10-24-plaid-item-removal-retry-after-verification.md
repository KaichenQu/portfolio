---
type: case-design
date: 2026-10-24
tags: [design, backend, go, retry, third-party-api]
aliases: [Plaid 一直扣费, 删除失败重试, 4xx 无限重试, 解绑一直报 502, 孤儿队列]
status: solved
---
# Plaid Item 删除与验证后重试

KairoTrade 用 Plaid 验证用户的账户，Plaid 是把应用跟用户的银行或券商账户接起来的服务。验完就用不着这条连接了，本该删掉。可到 10/24 为止一直没删过，而 Plaid 对每条连接按月收费，不删就一直收。要删得带上应用为这条连接拿到的 access token（访问凭据），这个 token 又只放在内存里，丢了，连接就再也删不掉。

最后的做法是服务端一直留着 token，直到删成功。删失败的进队列，前后最多试 3 次，碰上永久性的 4xx 错误就马上放弃。走到这一步过了三轮评审，因为每一轮都在上一轮的修法里挑出了新缺陷。最后一个缺陷现在还在：队列本身也放在内存里，一重启就丢。

![删成功就丢掉 token，暂时失败就留在内存里的重试队列，服务一重启队列就没了。](../../Diagrams/2026-10-24-plaid-item-removal-retry-after-verification.removal-states.svg)

## 问题

这是第二次全仓库审计查出来的。token 只存在内存里，24 小时过期或者进程重启就没了，而 Plaid 的删除接口从来没有调过。

除了删除，别处都不用这个 token。可它一丢，对应的那条连接就再也删不掉，每个月照样扣钱。所以设计上的约束只有一条：token 得比每一次失败的删除活得更久。

## 候选方案

审计给了两条路：

- A. 验证完马上删，只留状态。
- B. 在清理和关机的时候逐个删。

修复选了 A，加上次数有限的重试，后面几轮评审又把这个重试改了又改。

## 评审轮次

| 轮次 | 发现的缺陷 | 改动 |
| --- | --- | --- |
| 审计 | token 只在内存里，也从没调过删除，连接永远计费 | 验证完马上删 |
| 第一次评审 | 删除一旦失败就丢了 token，连接照样永远计费 | token 留在服务端并重试 |
| 第二次评审 | 永久性错误会无限重试，用户断开连接每次都报 502 | 改用队列，最多试 3 次，永久性错误直接放弃；断开连接不再等 Plaid |
| 发布 | 队列在内存里，重启就丢，窗口约 3 分钟 | 未做 |

每次改完，前一个问题解决了，又带出新的。马上删，token 就只活一次调用那么久，那次调用失败了，连接就跟以前一样漏掉。留着 token 重试，漏是堵住了，可它对所有失败一视同仁，碰上永远不会成功的 4xx 错误也一直试下去。用户点断开又要等它，结果断开也跟着失败。加了上限的队列，才让重试停得下来。

## 结果

删除失败以后，队列拿着 token 接着试，总共 3 次。碰到永久性错误就放弃，记一条日志。队列不在用户的请求里跑，所以断开连接不用等 Plaid 就能返回。

这版发布接受了内存里的队列，持久化的没有做。在约 3 分钟的窗口里一旦重启，排着队的 token 就丢了，那些连接会继续计费。

最终版本过了 Go 的静态检查，开着竞态检测的测试也全过，一共 10 个包，然后发布了。

## 经验

调用可能失败的清理之前，先把清理要用的东西存住。这次删除靠的是 token，它要是活不过一次失败的删除，那一次失败就会让连接永远漏掉。这跟 [[zh/Techniques/persist-id-before-next-step|persist-id-before-next-step]] 是同一条原则。

重试要有两道限制，一道分清临时错误和永久错误，一道限次数。缺了第一道，永久性错误会一直循环。

用户的操作不要等第三方清理。队列把清理挪出去之前，断开连接一直报 502。

修复要当成新设计来审。这次每一轮挑出来的缺陷，都是上一轮修法带进来的，所以下次我会这么审。

带着已知的缺口上线，要写清楚缺口有多大。这里的队列重启就丢，这次发布就把留下的窗口记下来了。

## 参考

- 修复：PR #76；发布：PR #78；对应的 issue：#73
- 审计指出的位置：`internal/accounts/connection_security.go:155-159` 和 `internal/accounts/aggregators.go:88-99`
- Plaid 的删除接口：`/item/remove`（Plaid 把每条连接叫作 Item）
- 放弃删除时的日志：`PLAID_REMOVE_ABANDONED`
- 跑过的检查：`go vet ./...` 和 `go test -race ./...`

## 相关

- [[zh/Techniques/persist-id-before-next-step|persist-id-before-next-step]]
- [[zh/Cases/Design/2026-11-04-structure-assistant-submit-recovery-and-abandon|2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Glossary/PR|PR]]
