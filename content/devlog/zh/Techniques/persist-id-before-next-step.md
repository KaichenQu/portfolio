---
type: pattern
date: 2026-11-09
tags: [idempotency, recovery, frontend-state, workflow]
aliases: [刷新页面流程断了, 多步请求怎么恢复, 先存 id 再发请求, 崩溃后接着做]
---
# 下一步之前先存 id

有些事要连发一串请求才能做完，每个请求都要带上服务端在前一步返回的 id。页面要是在中间崩溃或者刷新了，客户端就得决定是接着做还是放弃，而它能依赖的只有手里还存着的 id。

所以服务端每给一个 id，我都会先存好，再发依赖它的下一个请求，存的地方要比页面内存活得久。这样一来，看存下来的 id 就知道服务端最多可能有什么。恢复还是放弃，客户端看自己的存储就能定，只有一种情况要去问服务端。

## 适用场景

整串请求由客户端来推，每一步都要用前一步的 id，任意两步之间都可能崩溃或刷新。

## 做法

1. 发第一个请求之前，先生成 [[zh/Glossary/Idempotency key|idempotency key]]，也就是客户端随请求带上的唯一值，服务端靠它把重试认作同一个请求。请求内容也一起定死，两样都存好。存不进去就什么都不发。
2. 每一步返回 id 以后，先存下来，再发下一步。
3. 重试时用存下来的 key 和 id，绝不重新生成。

![前一步的 id 先存好，再发下一个请求，崩溃以后还能找到服务端建了什么。](../Diagrams/persist-id-before-next-step.crash-window.svg)

## 原理

每次都是先存，再发可能新建对象的请求，所以看本地存了什么，就知道服务端最多有什么。

| 本地存了 | 服务端最多有 |
| --- | --- |
| 什么都没有 | 什么都没有 |
| 只有 key | 第 1 步创建的对象 |
| 有第 k 步的 id，没有第 k+1 步的 | 第 k+1 步创建的对象，要等第 k+2 步用上它的 id 才起作用 |
| 最终的 id | 已经完成的对象，按这个 id 恢复 |

要问服务端的就是第三行。第 k+1 步的回包如果丢了，服务端可能已经建好了对象，只是客户端没收到。放弃之前，我会先列出服务端在第 k 步那个 id 下面有什么，不直接假定没有。里面有还活着的就接回来，接着往下做。

![回包丢了以后，列出已存 id 下面有什么，就知道该接回来还是放弃。](../Diagrams/persist-id-before-next-step.abandon-check.svg)

## 注意

回包可能丢的那一步，建出来的东西必须自己不干活，比如草稿。如果建完就立刻开跑，就不能再指望服务端剩下的东西是闲着的了。

服务端还得能列出某个 id 下面有什么，不然那种不确定的情况解不开。

存 id 必须在下一个请求发出之前完成。为了攒一批再写而延后的保存不行，因为请求可能在 id 存好之前就发出去了。

碰到锁冲突，或者 [[zh/Glossary/Lease|Lease]]（共享资源的限时锁）冲突，拿同一个身份重试，绝不换新身份。

## 参考

- id 可以存在哪里：`sessionStorage`，或者放进事务
- 来源案例里的链路是 create → prepare → authorize → submit，prepare 之前存 `workId`，authorize 和 submit 之前存 `executionId`；放弃时先列出执行记录，有活着的就接回来

## 相关

- [[zh/Cases/Design/2026-11-04-structure-assistant-submit-recovery-and-abandon|2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[zh/Glossary/Idempotency key|Idempotency key]]
- [[zh/Glossary/Lease|Lease]]
