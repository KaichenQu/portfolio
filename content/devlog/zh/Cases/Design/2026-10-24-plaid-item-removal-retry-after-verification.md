---
type: case-design
date: 2026-10-24
tags: [design, backend, go, retry, third-party-api]
aliases: [Plaid 一直扣费, 删除失败重试, 4xx 无限重试, 解绑一直报 502, 孤儿队列]
status: solved
---
# Plaid Item 删除与验证后重试

KairoTrade 用 Plaid（把应用跟用户的银行或券商账户接起来的服务）连接验证用户账户，验完就用不着这个连接了，本该删掉。可到 10/24 为止一直没删过，Plaid 把每条这样的连接记成一个 Item，只要不删就按月收费，所以每个验过的连接都在一直扣钱。删 Item 得带着 access token（应用为某个 Item 拿到的凭据）去调 `/item/remove`，而这个 token 以前只放在内存里，丢了就再也删不掉了。

最后的做法是把 token 留在服务端直到删成功，删失败的进孤儿队列（orphan queue），总共最多试 3 次，撞上永久性 4xx 立刻放弃。这版修法前后过了三轮评审，每一轮都在上一轮的修法里挑出了新缺陷，最后挑出的那个现在还在，就是队列放在内存里。

## 背景与约束

第二次全仓库审计（main `2d4a7b3`）把它记为 should 级第 7 项：

```
internal/accounts/connection_security.go:155-159
internal/accounts/aggregators.go:88-99
```

审计看到的是，Plaid access token 只存在内存里，条目 24 小时过期或者进程一重启它就没了，而 `/item/remove` 从来没调过。

除了删除，别处根本不用这个 token。可它一丢，对应的 Item 就永远删不掉，每个月照样扣费。这里的约束是删除离不开 token，所以 token 得比每一次失败的删除活得更久。

## 候选方案

审计给了两条路：

- A. 在 `plaidComplete` 里验完马上调 `plaidRemove`，只留状态。
- B. 在 prune 和关机时逐个删 Item。

PR #76（`audit2-accounts`，claude2）选了 A，并加上有上限的重试。后面几轮评审把「有上限的重试」到底怎么做改了又改。

## 评审轮次

| 轮次 | 评审者 | 发现的缺陷 | 改动 |
| --- | --- | --- | --- |
| 审计 2 | 3 个 opus 审计员 | token 只在内存；从没调 `/item/remove`；Item 永远计费 | 验证后立刻删 |
| PR #76 评审 | Codex | 验证后立刻删，一旦失败就丢 token；Item 照样永远计费 | token 留服务端并重试 |
| PR #76 复审 | opus | 永久性 4xx 会无限重试；用户断开连接永远返 502 | 服务级孤儿队列，最多 3 次；遇永久性错误放弃并记 `PLAID_REMOVE_ABANDONED`；断开不再等 Plaid |
| 发布 | — | 孤儿队列放内存，重启就丢（窗口约 3 分钟） | 未做 |

每次改完，前一个问题解决了，又带出一个新的：

1. 立刻删除解决了「从不删」，但 token 的寿命被压到只有一次调用那么长，那一次调用失败了，Item 就跟以前一样漏掉。
2. 留着 token 重试把泄漏堵上了，可它对所有失败一视同仁，碰上永远不会成功的永久性 4xx 就一直重试下去。用户点断开又在等它，结果每次都返 502。
3. 有上限的孤儿队列收住了无限重试。现在 token 跟队列活得一样久，而队列在进程退出时就没了。

PR #76 前后过了两轮 opus 评审、两轮 Codex 评审和两轮修改。

## 决定

删除失败以后，孤儿队列把 token 留在服务端接着试，总共 3 次。遇到永久性 4xx 就直接放弃，记一条 `PLAID_REMOVE_ABANDONED`。队列跑在服务层，所以用户断开连接不用等 Plaid 就能返回。

![验证后，Plaid 移除成功就丢弃令牌，短暂失败则留在内存队列重试，服务重启会丢失队列。](../../Diagrams/2026-10-24-plaid-item-removal-retry-after-verification.removal-states.svg)

这版发布接受了内存队列。重试窗口里一旦重启，排着队的 token 就丢了，那些 Item 会继续计费，源材料估的窗口大约 3 分钟。

## 验证

| 检查 | 结果 |
| --- | --- |
| `go vet ./...` | 无问题 |
| 在 #76 最终 head（`a8f509d`）跑 `go test -race ./...` | 10 个包通过 |
| 发布 | PR #78（`integration/audit-2` → main），合并 `8051511`；issue #73 已关 |

## 范围之外（YAGNI）

持久化的孤儿队列没做。源材料把内存队列记在「未做」里，附上了上面约 3 分钟的重启窗口。

## 经验与小技巧

调一个可能失败的清理之前，得先把清理要用的东西存住。这里删除靠的是 token，token 要是活不过一次失败的删除，那一次失败就会让资源永远漏掉。这跟 [[zh/Techniques/persist-id-before-next-step|persist-id-before-next-step]] 是同一条原则，只是落在了服务端句柄上。

重试要有两道限制，一道区分临时错误和永久错误，一道限最大次数。缺了第一道，永久性 4xx 会一直循环。

面向用户的操作不要卡在第三方清理上。在孤儿队列把清理挪出断开链路之前，用户断开一直报 502。

下次我会把每个修复当成新设计来审，因为这次每一轮挑出来的缺陷，都是上一轮修法带进来的。

这里的队列在内存里，重启就丢，这种东西上线时我应该像这次一样把它留下的敞口写清楚。

## 相关笔记

- [[zh/Techniques/persist-id-before-next-step|persist-id-before-next-step]]
- [[zh/Cases/Design/2026-11-04-structure-assistant-submit-recovery-and-abandon|2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Glossary/PR|PR]]
