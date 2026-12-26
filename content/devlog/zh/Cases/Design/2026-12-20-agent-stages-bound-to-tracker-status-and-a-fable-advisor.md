---
type: case-design
date: 2026-12-20
tags: [design, multi-agent, claude-code, context-engineering, hooks, dotfiles, chezmoi]
aliases: [省 token, 难题问 Fable, 顾问子代理, 按任务大小选模型, 派发规则拆分]
status: solved
publish: true
---
# 按看板状态拆分代理阶段规则与 Fable 顾问模式

2026-12-20，我让代理把 [[zh/Glossary/chezmoi|chezmoi]] dotfiles 里的全局代理规则重构了一遍，想在保住质量的前提下把 token 消耗压下来。之前费 token 的地方是，bot 起的每个主控（负责一个 issue 的主会话）从头到尾都跑额度最紧的 Fable，而且只要碰到派发规则，就得把 42,847 B 的 skill 文件整篇读进来。现在每个 issue 还是只开一个主控会话，自托管 Multica 看板的状态标明走到了哪一步、该读哪一份规则文件；中小任务改用 `sonnet` 或 `opus` 做主控，只在决策点或者卡住的时候通过只读的 `advisor` 子代理问 Fable，大任务照旧用 Fable 做主控。

这次查资料没找到「按阶段拆流程对比不拆流程」的实测数据，所以省钱这一点是按文件字节数和模型单价算出来的预期，还没有实测。常驻加载的文件因为加了阶段表多了 1,270 B（24,207 B 涨到 25,477 B），按需加载的派发 skill `delegation-details/SKILL.md` 则从整篇 42,847 B 拆成了 2,580 B 的索引加各阶段单独的文件（2,300 B 到 15,547 B）。7 个提交已经合进 `main`（https://github.com/KaichenQu/dotfiles/compare/691f03c...327fa84 ），合之前两轮 Opus 审查查出 1 处上线顺序问题和 6 个这次改动带出来的缺陷，全部修完才合的。

![一个 issue 跨五个看板状态仍留在同一个会话里；每个阶段只读对应规则文件，小改动跳过调研，非 Fable 主控带 Question、Files、Evidence 三段去问只读的 Fable advisor。](../../Diagrams/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor.stage-flow.svg)

## 背景与约束

我在同一台 Mac 上跑着好几套编码代理席位：Claude 主控（我手选的时候跑额度最紧的 Fable）、干活席位（`claude2`、经 `agy` 调的 Gemini、Codex，还有不耗额度的本地 Qwen 席位 `claude4`），以及一个 Orca 中继 bot，它给自托管 Multica 看板上的每个 issue 起一个主控会话。全局规则放在 `~/.claude/` 下面，`rules/*.md` 每次会话都加载，skill 按需加载，`seats.py` 负责挑席位和模型，`delegate_guard.py` 是个 PreToolUse hook（工具调用前拦一道的脚本），把违规的启动挡掉。

2026-12-20 之前，bot 起来的主控整个 issue 期间都跑 Fable，连只是看子代理报告、跑命令的轮次也按 Fable 计费。任何步骤只要碰到席位或启动规则，还得整篇加载 42,847 B 的 `delegation-details/SKILL.md`。

我先让代理查了一遍外部资料，然后直接拍板把下面六条写成全局规则，不设试用期。我打算看接下来几个 issue 来判断效果，所以每个 issue 走到哪一步必须在看板上看得见。

1. 每个 issue 只留一个会话，看板状态只标阶段。
2. 调研阶段跑中档模型，产出简短结论，摘录原话当证据。
3. 哪个阶段的规则到哪个阶段再读，不一口气全加载。
4. 小改动跳过调研。
5. 清理继续绑在合并动作上，并核对清理的覆盖面。
6. 中小 issue 跑 Sonnet 或 Opus 主控，只在决策点或卡住时请教 Fable；大任务保持 Fable 主控。

## 候选方案

### 按状态起不同会话或 workflow handler

第一种是把每个看板状态绑到各自的代理或 handler 上，比如 `research` 跑规划代理，`in_progress` 跑实现代理，`in_review` 跑审查代理。这样每个状态的提示词干净隔离，也不用维护长会话。可是每次交接都会丢上下文，而且在这套环境里，一个新子代理光第一条请求平均就要花掉约 67k tokens，把一个 issue 拆成三四个会话，这笔冷启动开销就要付三四次。

### Claude Code 自带的 `/advisor`

第二种是主控跑 Sonnet 或 Opus，打开 Claude Code 内置的 `/advisor` 命令，遇到难处自动升级给强模型，不用写自定义子代理，也不用加 hook 校验。但 Claude Code 文档（https://code.claude.com/docs/en/advisor.md ，2026-12-20 查阅）已经把 `/advisor` 标成弃用，订阅版会在 2027-01-05 UTC 关闭，原文写的是 "Claude Code has been optimized to run without Advisor, so we recommend choosing a single strong model with /model instead."（Claude Code 已经针对不带 Advisor 的运行做过优化，建议直接用 `/model` 选一个强模型）。它每次调用还会不走缓存地重读整段对话记录，次数也没有上限。

### 单会话配受 guard 约束的 `advisor` 子代理

第三种是一个 issue 保持一个主控会话，看板状态由主控自己用 `--no-start`（只改状态，不启动代理）去改，`delegation-details/SKILL.md` 拆成索引加按阶段的单独文件，启动时用 `seats.py controller --size` 定主控模型，请教顾问走只读的 Fable `advisor` 子代理，格式和次数交给 `delegate_guard.py` 校验。这样单会话的上下文能保住，Multica 看板也看得见阶段变化，还不会多触发运行。Fable 的钱只花在带原话证据的明确问题上，而且不依赖快要下线的内置功能。代价是多出规模分级、一次性的 pick 票据和自定义看板状态，还有一套 guard 规则要跟 dotfiles 仓库外面的 bot 启动文档保持同步。

## 决定

最后定的是第三种：保持单会话，派发 skill 按阶段拆开，只读的 Fable `advisor` 子代理由 `delegate_guard.py` 管住。

顾问模式的外部依据是 Anthropic 2026-04-09 的文章 https://claude.com/blog/the-advisor-strategy ，里面 Sonnet 配 Opus 顾问在 SWE-bench Multilingual 上涨了 2.7 分，成本降了 11.9%，API 顾问工具每次输出约 400 到 700 tokens。按阶段拆流程和整段跑完之间的实测对照，网上没查到，所以这里预期能省钱，靠的是规则文件字节变少了，再加上 Sonnet、Opus、Fable 之间的单价差。

## 阶段表与文件字节

阶段表落在 `rules/delegation.md` § Stages：

| 阶段 | 看板状态 | 负责方 | 该阶段读什么 |
| --- | --- | --- | --- |
| 定规模与启动 | `todo` | bot 按描述定规模，启动 `seats.py controller` 打出的模型 | `advisor.md` § Size gate |
| 调研 | `research`（调研） | 主控自己切状态；Sonnet 读代码 | `research.md` |
| 实现 | `in_progress` | 每处改动单一写者 | `seats.md`、`launch.md` |
| 审查 | `in_review` | 另一席位新上下文跑 `pre_push_review.sh` | `orca-controller.md` |
| 合并与清理 | `done` | 会话在报完前清，bot 在合并时清 | `cleanup.md` |

拆分 `delegation-details/SKILL.md` 前后的字节数：

| 加载时机 | 改动前 | 改动后 |
| --- | --- | --- |
| 每次会话（`CLAUDE.md`、`RTK.md`、三份 rules 文件） | 24,207 B | 25,477 B |
| 任一碰到 `delegation-details` 的步骤 | 42,847 B | 2,580 B 索引 + 该阶段文件 |
| 规模分级与请教（`advisor.md`） | - | 4,448 B |
| 调研（`research.md`） | - | 2,300 B |
| 挑席位（`seats.md`） | - | 13,039 B |
| 起 worker（`launch.md`） | - | 15,547 B |
| 本地席位助手（`claude4.md`） | - | 7,808 B |
| 主控收尾（`orca-controller.md`） | - | 4,302 B |
| 清理（`cleanup.md`） | - | 2,699 B |

常驻文件为了放下阶段表涨了 1,270 B，换来的是只跑调研或清理的步骤现在加载不到 5.3 KB，不用再整篇读 42.8 KB。

## 规模分级、调研与顾问约定

### 规模分级

bot 读 issue 的文本定规模，再跑 `seats.py controller --size <size>`：

| 规模 | 范围 | 主控模型 | 调研 |
| --- | --- | --- | --- |
| `small` | 小修或纯文档 | `sonnet` | 跳过 |
| `medium` | 单个 [[zh/Glossary/PR|PR]]、单个仓库、改动约 400 行以内（拿不准时默认此档） | `opus` | 执行 |
| `large` | 跨 [[zh/Glossary/PR|PR]]、跨仓库、涉及契约/迁移/数据模型/架构决策，或 3 个及以上并行 worker | 额度够用 `fable`，否则 `opus` | 执行 |

`seats.py controller` 先打印选中的模型，再把票据写进 `~/.claude/logs/controller-pick.json`。只有 15 分钟内存在 `fable` 票据，`delegate_guard.py` 才放行 bot 的一次 Fable 启动，放行完立刻把票据删掉。主控自己为大块工作再起子主控时用 `opus`，因为只有 bot 能起 Fable。

### 调研阶段

读代码交给 Sonnet（`seats.py pick --task research`，席位顺序先 `claude2` 后 `agy`，不用 Codex）。结论压在两页以内，分五段写回 issue：现状（带 `file:line` 和原话行）、跑过的命令、规模判断、推荐路线、待定决策。根据这份结论拍板的人得先抽查两三条引用，因为强模型只看摘要的话，会基于自己没读过的文件做推理。

### 顾问请教

请教就是一次 `Agent` 调用，目标是跑 Fable 的 `~/.claude/agents/advisor.md`（`tools: Read, Grep, Glob`，`maxTurns: 20`，`omitClaudeMd: true`）。顾问看不到主控的对话历史，所以请求里 `Question:`、`Files:`、`Evidence:`（必须是原话行，不准写摘要）缺任何一段，guard 都会拦下来。同一个会话问超过三次，说明这个 issue 本来就该定成大任务，guard 从第四次起给提醒。

## 看板改动

自托管的 Multica 工作区新增了自定义状态 `research`（显示名「调研」），创建时传的是 `--category started`（接口返回里落成 `"category": "in_progress"`），加进了默认工作流，handler 设为 `{"handler":{"type":"none"}}`。工作区上下文里补了一句话（27,124 B 涨到 27,453 B），写明任何代理都不因为 issue 处于 `research` 而启动、回复或汇报。

改动前后都给状态列表、默认工作流和工作区上下文存了快照，线上还做了两次验证，看安不安全、能不能退回去。

1. 挑了我自己名下一个处于 `in_review`、已经有 4 次代理运行的 issue，用 `multica issue status <id> research --no-start` 切到 `research`。13 秒后查 `issue runs` 还是 4 次；切换后第 17 秒用 `issue status <id> in_review --no-start` 切回去；切回约 7 分半后再查，仍然是 4 次。
2. 拿回滚步骤文件跑干跑测试 `workflow update <id> --steps-file rollback-steps.json --map research=in_progress --dry-run`，返回的是：

```json
{"dry_run": true, "plan": {"affected_issues": 0, "required": [], "total_issues": 0, "unchanged": []}}
```

## 实施与审查抓出的问题

改动是 Fable 主控统筹的。三个 Sonnet 子代理扫了 30 个仓库的指令文件，找出 2 个仓库有冲突条款、3 个只是重复，另有一个 Sonnet 子代理查外部文档，还有一个 Sonnet teammate 写 `seats.py`、`delegate_guard.py` 和测试。本地 Qwen 席位（`claude4`）这次没用上。测试收尾是 `delegate_guard: 225/225 ok` 和 `seats: all checks passed`。

之后一个 Opus 子代理分两轮审查了前四个提交，查出 1 处上线顺序问题和 6 个这次改动自己带进去的缺陷，全部在合入前修掉了。

1. 拦截比满足它的流程先上线了。guard 开始拦所有不带新鲜 `seats.py controller` 票据的 Fable 启动，可是 bot 的启动步骤写在 dotfiles 仓库外面，当时的 worker 改不到。修法是写一份替换文本 `bot-procedure-changes.md` 交给 bot 先应用，同时让 guard 的拒绝提示直接给出该跑哪条命令。
2. 先写文件再打印结果。`seats.py controller` 原来先写 `controller-pick.json` 再打印模型名，而 Bash 沙箱里 `~/.claude/logs` 不可写，命令直接抛 `PermissionError`，连 `small` 档都打不出模型名。改成先打印并 flush，再去写文件，遇到 `OSError` 就写到 stderr，只有 `fable` 档返回退出码 1。
3. 全局只有一个槽的票据能无限复用，一张 `fable` 票据在 15 分钟内可以放行任意多次 Fable 启动。现在放行一次就删掉票据文件。
4. 规则里写了自家 guard 会拦的做法。规则说每个主控做调研时都能起 Opus 子代理，可模型阶梯限制子代理不能高过父会话，Sonnet 主控一调就会被拦。以前主控全跑 Fable 时这句没事，一按规模分级就出问题了，改成「在 Opus 或 Fable 主控下可用 Opus」。
5. 文档写的范围比 guard 宽。规模分级写着连主控起的子主控也涵盖，但 guard 只允许 bot 起 Fable，所以改成主控自己起的大任务子主控跑 `opus`。
6. 还有一条 hook 看不见的绕过路径。用 `SendMessage` 追问已经结束的 advisor，能绕过三段格式检查和次数统计，因为 hook 只匹配 `Agent`，不匹配 `SendMessage`。处理办法是在 `advisor.md` 里把边界写明：一个问题调用一次，追问得重新发起一次请教。

第二轮审查还拿 `bot-procedure-changes.md` 去对 bot 的真实文件（`relay.md` 和 `multica-handoff.md`），揪出几处起止落在行中间的锚点（照着贴会拼出 `4. 4. Before...` 和 `file::`），还补上两处遗漏：bot 提示词模板里残留的 Opus 调研那句，以及 `open-work-scan.py:82` 漏了 `"research"`，导致孤儿扫描会漏扫。修完才 fast-forward 到 `main`。

收尾时还出了个小插曲。跑完测试，主控用 `rm -rf dot_claude/scripts/__pycache__` 清没追踪的 `.pyc`，顺手把一个已经在 git 追踪里的 `flash_client.cpython-314.pyc` 也删了，不过 `git status --short` 马上亮出 ` D`，用 `git checkout --` 恢复了。

## 不做范围（YAGNI）

我没设试用期，决定六条规则直接上线，靠真实的 issue 检验。

按状态自动触发也不做，Multica 的 `research` 步骤保持 `{"handler":{"type":"none"}}`，看板只展示阶段，不自动起会话。

`SendMessage` 也没有另挂 advisor hook。追问得重新请教这一点只写成规则里的限制，不加第二条 hook 路径。

## 教训与小技巧

guard 是按模型档位放行的，谁跑什么模型一改，哪些旧规则还合法也跟着变。下次只要动会话或主控的模型档位，我会把所有规则和提示词对着模型阶梯 guard 重新核一遍，guard 新增前置条件时，调用方的流程要一起上线，或者把先后顺序写明（[[zh/Agents/rule-and-guard-changes-recheck-callers|规则与 guard 变更要回查调用方]]）。

又打印结果又往磁盘记状态的 CLI，要先打印再写盘，因为沙箱里的调用方可能只需要 stdout，而状态文件的路径是只读的（[[zh/Agents/print-result-before-writing-sandboxed-state|先输出结果再写沙箱可能拦住的状态文件]]）。

## 相关笔记

- [[zh/Cases/Design/2026-07-25-trimming-claude-md-and-splitting-agents-index|上下文工程下的 CLAUDE.md 精简与 AGENTS.md 入口拆分]]
- [[zh/Agents/rule-and-guard-changes-recheck-callers|规则与 guard 变更要回查调用方]]
- [[zh/Agents/print-result-before-writing-sandboxed-state|先输出结果再写沙箱可能拦住的状态文件]]
- [[zh/Agents/widening-a-hook-matcher-revisits-every-rule|扩大 hook matcher 会改变每条旧规则的含义]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|先验证 hook 真能触发，再信任它]]
- [[zh/Agents/npm-ci-eperm-inside-the-command-sandbox|命令沙箱里给 npm 指到 $TMPDIR 下的缓存]]
- [[zh/Techniques/triage-review-findings-then-recheck-a-closed-list|审查意见先分流，再按封闭清单复查]]
- [[zh/Techniques/drawing-module-boundaries|模块边界]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|YAGNI 与当前需求]]
- [[zh/Glossary/PR|PR]] · [[zh/Glossary/chezmoi|chezmoi]] · [[zh/Glossary/worktree|worktree]]
