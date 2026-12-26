---
type: case-design
date: 2026-10-24
tags: [design, backend, go, retry, third-party-api]
aliases: [Plaid 一直扣费, 删除失败重试, 4xx 无限重试, 解绑一直报 502, 孤儿队列]
status: solved
---
# Plaid Item 删除与验证后重试

KairoTrade 用 Plaid 来验证用户的账户，Plaid 这个服务可以把应用跟用户的银行或券商账户连起来。验证完，这条连接就用不到了，本来应该删掉。可是到 10/24 为止从来没有删过，而 Plaid 对每条连接按月收费，只要不删就一直收。删除的时候要带上应用为这条连接拿到的 access token（访问凭据），可这个 token 只存在内存里，一旦丢了，这条连接就再也删不掉了。

最后的做法是，服务端一直留着 token，直到删除成功。删除失败的会放进队列，前后最多试 3 次，如果碰到永久性的 4xx 错误，也就是再试也不会成功的那种，就马上放弃。改成这样经过了三轮评审，因为每一轮都会在上一轮的改法里找出新的问题。最后找出的那个问题现在还没解决，就是队列本身也放在内存里，一重启就丢。

![删成功就丢掉 token，暂时失败就留在内存里的重试队列，服务一重启队列就没了。](../../Diagrams/2026-10-24-plaid-item-removal-retry-after-verification.removal-states.svg)

## 问题

这个问题是第二次审计整个仓库的时候查出来的。token 只存在内存里，24 小时过期或者进程重启以后就没了，而代码从来没有调用过 Plaid 的删除接口。

这个 token 除了用来删除连接，没有别的用处。可它一丢，对应的那条连接就再也删不掉，每个月照样扣钱。所以设计上的要求只有一条，就是不管删除失败多少次，token 都得还在。

## 候选方案

审计给了两条路：

- A. 验证完马上删，只留状态。
- B. 在清理和关机的时候逐个删。

最后采用的是 A，再加上有次数限制的重试，后面几轮评审又反复改了重试的做法。

## 评审轮次

| 轮次 | 发现的缺陷 | 改动 |
| --- | --- | --- |
| 审计 | token 只在内存里，也从没调过删除，连接永远计费 | 验证完马上删 |
| 第一次评审 | 删除一旦失败就丢了 token，连接照样永远计费 | token 留在服务端并重试 |
| 第二次评审 | 永久性错误会无限重试，用户断开连接每次都报 502 | 改用队列，最多试 3 次，永久性错误直接放弃；断开连接不再等 Plaid |
| 发布 | 队列在内存里，重启就丢，窗口约 3 分钟 | 未做 |

每次改完，前一个问题解决了，又会带来新的问题。先是改成验证完马上删，可 token 只留到这一次调用结束，要是这次调用失败了，连接还是跟以前一样删不掉。后来改成留着 token 重试，这个问题解决了，可是不管因为什么失败，它都会重试，碰上永远不会成功的 4xx 错误也一直试下去。用户点断开连接，又要等这个重试，结果断开也跟着失败。最后换成有次数上限的队列，重试才不会一直继续下去。

## 结果

删除失败以后，token 会留在队列里接着重试，总共试 3 次。碰到永久性错误就直接放弃，并记一条日志。队列是单独跑的，不在用户的请求里，所以断开连接不用等 Plaid 就能返回。

这次发布的版本，队列还是放在内存里，没有做持久化。这就留下了约 3 分钟的窗口，服务要是在这段时间里重启，排着队的 token 就丢了，那些连接会继续收费。

最终版本通过了 Go 的静态检查，一共 10 个包的测试，开着竞态检测跑，也全都通过了，然后就发布了。

## 经验

清理操作有可能失败，所以在调用之前，要先把它需要的东西存好。这次删除连接要用 token，如果删除一失败，token 就跟着没了，那么只要失败一次，这条连接就永远删不掉了。这跟 [[zh/Techniques/persist-id-before-next-step|persist-id-before-next-step]] 讲的是同一个道理。

重试要有两个限制，一个是分清临时错误和永久性错误，另一个是限制次数。没有第一个，碰到永久性错误就会一直重试下去。

用户的操作不应该等第三方的清理做完。在用队列把清理挪到请求外面之前，断开连接一直报 502。

修复也要像新设计那样来评审。这次每一轮找出来的问题，都是上一轮的改法带进来的，所以下次我会这么做。

如果知道还有问题没解决，但还是要上线，就把影响有多大写清楚。这里的队列一重启就会丢，所以这次发布把有风险的那段时间记了下来。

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
