---
type: case-design
date: 2026-11-04
tags: [design, frontend, backend, idempotency, recovery, frontend-state, workflow, openapi]
aliases: [请求丢了怎么重试, 重复提交防护, 幂等提交链, 放弃前先查服务端, 断了接着原执行跑]
status: wip
publish: true
---
# 结构方案助手的提交恢复与放弃

结构方案助手会把 CAD 改动做成一张张卡片，用户确认一张，就要走六步才能提交上去。中间哪一步的回包丢了，浏览器就不知道服务端到底建了什么，可它还得接着往下走，又不能把同一个请求建两遍。

现在的做法是，服务端每返回一个 id，浏览器都先存下来再发下一步，这样看手里有哪些 id，就知道服务端最多有什么。由此定了三件事：卡片内容在发第一个请求之前就冻结，放弃一张卡片之前先问服务端，结构类的执行不再占用每个任务唯一的执行槽。前两件已经合并，第三件是单独的改动，写这篇的时候还在做。这个技巧单独写了一篇，见 [[zh/Techniques/persist-id-before-next-step|下一步之前先存 id]]。

## 做法

提交的时候，先在服务端建工作项，再准备执行，然后授权、提交。浏览器把这些 id 存在只属于当前标签页的存储里。它自己生成的 id 当 [[zh/Glossary/Idempotency key|幂等键]] 用，也就是拿同一个键重试，服务端会认回原来的对象，不会新建。

![面板每拿到一个 id 就先存下来，再发要用到它的下一个请求。](../../Diagrams/2026-11-04-structure-assistant-submit-recovery-and-abandon.submit-chain.svg)

| 时刻 | 浏览器存了什么 | 服务端可能有什么 |
| --- | --- | --- |
| 创建之前 | 自己的键和冻结的卡片 | 最多一个草稿工作项 |
| 创建之后、准备之前 | 工作项的 id | 最多一个准备好的执行 |
| 准备之后、提交之前 | 执行的 id | 都有可能，按这个 id 恢复 |

准备好的执行，就算 id 没传回浏览器也不碍事。授权和提交都要用这个 id，所以它跑不起来，也不算占着任务。

卡片的标题和草稿在第一个请求之前冻结，没存成功就什么都不发。这样用户后来再改卡片，也不会顶着旧草稿的身份交上去。

别的卡片在后台恢复，可能会短暂占住任务，让请求撞上冲突。这种情况用同一个身份最多重试三次。次数是从会话摘要里抄来的，没有回最终代码里核对。

## 选型

| 要定的事 | 没选 | 选了 |
| --- | --- | --- |
| 放弃卡片 | 只在浏览器里标成放弃 | 先问服务端，还活着的执行就接回来 |
| 执行槽 | 每个任务只许有一个没跑完的执行 | 结构类的执行不占槽 |

放弃卡片的第一版就是只在本地标，评审没过。评审的人问，准备那一步的回包要是丢了，服务端可能已经有执行，只是浏览器没看到，「已放弃，没运行过」凭什么成立？以后怎么对账？下一批卡片又怎么保证不会把同一个请求再建一遍？

![放弃卡片之前先查服务端有没有执行，能恢复的就接回来，没有才标成没运行过。](../../Diagrams/2026-11-04-structure-assistant-submit-recovery-and-abandon.abandon-decision.svg)

现在只要卡片已经有工作项，浏览器就会先查它下面的执行。没有工作项，服务端就没有执行，一个请求都不发。查到还有活着的就接回来，卡片仍然能恢复，一个都没有，才标成放弃。不管哪种，卡片都留着自己的键，下一批会沿用这个身份，不会建出第二个工作项。代价是已经跑完的执行也会接回来，显示成已受理。我接受了，因为这个说法是准确的，规则也简单，浏览器里的状态不会跟服务端打架。

执行槽的代价是 11/03 看出来的。三张卡片一起确认，服务端收了第一张，第二张收到：

```
409 TASK_EXECUTION_BUSY "当前聊天仍有执行或待答问题，暂不能提交新执行或修改输入。"
```

![第一张卡片占了唯一的槽，第二张没收，整批停下来等人手动恢复。](../../Diagrams/2026-11-04-structure-assistant-submit-recovery-and-abandon.execution-slot.svg)

后面每一张都要等前一个跑完，用户再手动恢复，才能交上去。没有丢，也没有重复，只是变成了一个接一个跑，而面板上明明写着最多同时跑 10 个。这个限制是更早的改动带进来的。我在 2026-11-04 定了，结构类的执行不占槽，另开一个改动来做。

## 结果

在本地跑了三轮浏览器测试，看到两点：

- 创建和提交的回包丢了以后，恢复用的还是同一组 id，服务端每张卡片正好一个工作项、一个执行。
- 20 张卡片换掉 10 张，总数还是 20，留下的 10 张跟第一轮逐字节一样。

放弃再接回这条路只有单元测试覆盖，没有在浏览器里跑过。

## CI 误判

第一次 CI 失败的地方，跟这个功能没有关系。有一步会重新生成接口描述，再跟提交的那份比，结果有两个值换了位置：

```
               enum:
-                - mock
                 - real
+                - mock
```

有个模型把这两个值的顺序写反了，跟别的模型都不一样。生成器会把同名的列表合并，合出来的顺序在 Mac 和 CI 上不同。

重新生成文件的那个代理其实看到了这行变化。它以为是提交的文件过期了，觉得改回去 CI 会失败，就留下了。修法是恢复主分支原来的顺序，再另开一个改动把写反的模型对齐。教训记在 [[zh/Agents/regenerated-contract-nondeterministic-enum-order|重新生成契约后的 hunk 取舍]]。

## 经验

要用到某个服务端 id 的步骤，发出去之前先把 id 存好。存下来的 id 限定了服务端最多有什么，恢复和放弃的时候都心里有数。

放弃之前先问服务端，还活着的就接回来。这样规则只有一条，浏览器也不会跟服务端对不上。

重新生成的文件翻动了不相关的地方，先怀疑生成器。这次把它当成了文件过期，其实是生成的结果本来就不固定。

## 参考

- 已合并的改动：PR ▒▒▒▒，对应 issue ▒▒▒▒
- 带进串行限制的改动：PR ▒▒▒▒（批量确认），跟 PR ▒▒▒▒ 的十路并发冲突
- 不占执行槽的改动：分支 `fix/structure-execution-occupancy`
- 对齐顺序的改动：分支 `fix/structure-source-enum-order`
- 放弃卡片的函数：`abandonPromptSuggestion`，统计占用的是 `task_execution_occupancy`
- 会重试的冲突：`409 TASK_ACTIVITY_CONFLICT`

## 相关

- [[zh/Techniques/persist-id-before-next-step|persist-id-before-next-step]]
- [[zh/Agents/regenerated-contract-nondeterministic-enum-order|regenerated-contract-nondeterministic-enum-order]]
- [[zh/Cases/Design/2026-10-15-structure-run-parallelism-capacity|2026-10-15-structure-run-parallelism-capacity]]
- [[zh/Glossary/Idempotency key|Idempotency key]] · [[zh/Glossary/Lease|Lease]]
- [[zh/Glossary/Playwright|Playwright]] · [[zh/Glossary/e2e|E2E]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/CI-CD|CI-CD]]
