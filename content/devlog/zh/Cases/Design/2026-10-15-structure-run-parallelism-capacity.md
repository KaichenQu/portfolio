---
type: case-design
date: 2026-10-15
tags: [design, backend, concurrency, admission, cli, ops]
aliases: [调高并发后全报错, 改 env 不生效, 信号量容量存数据库, 排队位置算错, 并发数改不动]
status: solved
publish: true
---
# 结构 Run 的并行度与池容量

试用站结构 run 的并发数 N 从 1 调到 2 后，所有新 run 都失败了。原因是 permit 池第一次用的时候把容量写进了数据库，后来改 env 文件里的 N，跟库里存的那行对不上，于是每次准入都报 `EXECUTION_RESOURCE_CONFIG_CHANGED`。

我在 [[zh/Glossary/PR|PR]] ▒▒▒▒ 里定的解法是新增 `trial_cli set-capacity` 命令，用来重写库里的容量，只要还有 permit 占着它就拒绝执行。同一个 PR 还让排队位置把 N 个槽全算进去。改完以后两个 run 并排跑，各花 104 s 左右，而串行估算要 195 s。

## 背景与约束

结构 Run 是试用站上的一次 CAD 编辑任务。run 启动前要过一道准入（admission），判断现在能开跑还是得排队。

准入靠的是 permit 池，就是容量为 N 的计数信号量（counting semaphore）。run 开跑领一个 permit（相当于预留），跑完归还，N 个 permit 全发出去以后，后面的 run 就进队列等着。

开着试用授权时，池子第一次使用会把容量写进 `execution_resource_pools` 表。之后 env 文件里照旧是 N，表里那行却一直是首次使用时的容量，两边一对不上，每次结构准入都抛 `EXECUTION_RESOURCE_CONFIG_CHANGED`。▒▒▒▒ 之前没有任何入口能改那一行。

基线上的表现是这样的：

| 步骤 | 结果 |
| --- | --- |
| N=1 跑一次 | 成功，库里存下容量 1 |
| 改 N=2，重启 | |
| 依次提交任务 A、任务 B | 两个立刻收到 `409` 拒绝 |

## 候选方案

### 方案 A：改 env 里的 N 再重启

基线试的就是这个。比对时认的是库里那行，那行不改，所有准入照样失败，偏偏又没有入口能改它。

### 方案 B：显式命令重写存储的容量

运维在主机上跑 `trial_cli set-capacity`。好处是改容量成了一个明确的动作，改前改后的值直接打出来，代价是上线要多跑一条手工命令。

## 决定

我选了方案 B，在 ▒▒▒▒ 里拆成三个提交：

| 任务 | 提交 | 改动 |
| --- | --- | --- |
| T1 | `▒▒▒▒▒▒▒▒▒▒▒▒` | `trial_cli set-capacity --kind structure` 或 `--kind prediction`；还有未释放预留时报 `EXECUTION_RESOURCE_IN_USE` 拒绝 |
| T2 | `▒▒▒▒▒▒▒▒▒▒▒▒` | 排队位置计入全部 N 个槽 |
| T3 | `▒▒▒▒▒▒▒▒▒▒▒▒` | `docs/structure-▒▒▒▒▒▒▒▒▒▒▒▒`、`deploy/trial/README.md` |

▒▒▒▒ 在 2026-10-15 04:42 UTC 合并，合并提交是 `▒▒▒▒▒▒▒▒▒▒▒▒`，pytest 通过数从 135 涨到 140。

`set-capacity` 只在 permit 全部空闲时才改容量，命令到的时候只要还有 run 占着 permit，它就报 `EXECUTION_RESOURCE_IN_USE` 失败，库里那行原封不动。

### 排队位置

页面会告诉每个排队的 run 前面还有几个。T2 按这条式子算：

```
runs_ahead = max(0, holding + older - (N - 1))
```

按变量名理解，`holding` 是正占着 permit 的 run，`older` 是排在自己前面、还没开跑的 run。前面占掉的 permit 少于 N 个时这个 run 才能起，所以前面得先结束 `holding + older - (N - 1)` 个。记录到的数字跟这个理解对得上：

| Run | holding | older | N | runs_ahead |
| --- | --- | --- | --- | --- |
| 第三个 run，C | 2 | 0 | 2 | 1 |
| 第四个 run | 2 | 1 | 2 | 2 |

第三个 run 是实测的，第四个 run 的 `runsAhead=2` 只有单元测试覆盖。

## 数据流

![A 与 B 同时占用两个许可，C 排队时前方计一项，许可释放后开始运行。](../../Diagrams/2026-10-15-structure-run-parallelism-capacity.queue-timeline.svg)

▒▒▒▒ 在 N=2 时测到的数据：

| 测量项 | 值 |
| --- | --- |
| 单独运行，任务 A | 98.0 s |
| 单独运行，任务 C | 96.4 s |
| 并行运行 A | 103.9 s |
| 并行运行 B | 104.0 s |
| A 与 B 提交间隔 | 65 ms |
| A 和 B 串行估算 | 195 s |
| 第三个 run 位置 | `runsAhead=1`，页面显示「排队中 · 前面还有 1 个」 |
| B 结束到 C 开始 | 0.35 s |
| C 耗时 | 97.8 s |
| `set-capacity` 输出 | `previousCapacity` 1 → `capacity` 2 |

并行跑的时候 A 比单跑多花了 5.9 s，可 A 和 B 全部跑完只用了串行估算的一半多一点。

run 并行期间，编辑 [[zh/Glossary/Lease|lease]] 照常生效，lease 就是对任务的限时占用。A 运行时，另一个浏览器上下文去抢 A 的编辑权，收到了 `409 TASK_EDIT_OCCUPIED`，那边 A 的页面是只读的（「其他窗口正在编辑，当前可查看与下载。」）。

### 试用部署主机上线

| 项目 | 值 |
| --- | --- |
| 执行人 | 负责人，2026-10-15 04:50Z |
| 输出 | `previousCapacity` 1 → `capacity` 2 |
| 健康状态 | ok |
| 之后的 N | 2 |

后来有份 10/17 的运维记录转进了任务简报（简报没有复核），上面记着主机的结构并发已经从 2 调到 4：

```
▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒=4
```

env 文件备份为 `api-env.bak-20261017T031414Z`。

## 不做（YAGNI）

预计等待时间（T5）我决定不做，页面只显示排队位置。第四个 run 的位置没有实测，`runsAhead=2` 有单测，但没在本地栈上实跑过。

N 要不要从 2 调到 3，原定看一周的 planning 延迟和 `RUNTIME_EXCEEDED` 次数再定。简报里没记这次评审，上面从 2 到 4 的改动来自另一份运维记录。

## 教训与技巧

首次使用时落库的上限就是数据库状态。容量写进库里以后，env 里的数字只代表我想要的值，要改得靠命令重写那一行，重启动不了它。

信号量的容量我只在它空着的时候改。还有预留没还时 `set-capacity` 直接拒绝，就不会出现 run 还拿着 permit、池子大小却在它脚下变了的情况。

有 N 个槽时，前面占掉的 permit 少于 N 个就轮到自己了，所以排队位置得把所有槽位算进去，要减 N - 1，不是减 0。

并行的耗时我会对着两条基线看。跟单跑比（A 是 98.0 s），看得出共享主机让每个 run 多花多少（5.9 s），跟串行估算比（195 s），看得出并行省回多少。

## 相关

- [[zh/Cases/Design/2026-11-04-structure-assistant-submit-recovery-and-abandon|2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Glossary/Lease|Lease]] · [[zh/Glossary/PR|PR]]
