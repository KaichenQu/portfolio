---
type: case-design
date: 2026-12-20
tags: [design, multi-agent, claude-code, context-engineering, hooks, dotfiles, chezmoi]
status: solved
publish: true
---
# 按看板状态拆分代理阶段规则与 Fable 顾问模式

==结论：2026-12-20 重构了 [[zh/Glossary/chezmoi|chezmoi]] dotfiles 里的全局代理规则，目标是在保证质量的前提下压低 token 消耗。每个 issue 仍只开一个主控会话，自托管 Multica 看板的状态用来标明当前阶段并决定加载哪一份规则文件；中小任务改跑 `sonnet` 或 `opus` 主控，只在决策点或卡住时通过只读的 `advisor` 子代理请教 Fable，大任务继续用 Fable 主控。==

==这次调研没找到「按阶段拆流程对比不拆流程」的实测数据，所以这里的省费是基于文件字节数和模型单价算出的预期，不是实测结果。== 常驻加载的文件因为加上阶段表多了 1,270 B（24,207 B 涨到 25,477 B），按需加载的派发 skill `delegation-details/SKILL.md` 则从整篇 42,847 B 拆成 2,580 B 索引加上各阶段独立文件（2,300 B 到 15,547 B）。7 个提交已合入 `main`（https://github.com/KaichenQu/dotfiles/compare/691f03c...327fa84 ），合入前两轮 Opus 审查查出 1 处上线顺序问题和 6 个改动带出来的缺陷，全部修完再合。

![一个 issue 跨五个看板状态仍留在同一个会话里；每个阶段只读对应规则文件，小改动跳过调研，非 Fable 主控带 Question、Files、Evidence 三段去问只读的 Fable advisor。](../../Diagrams/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor.stage-flow.svg)

## 背景与约束

同一台 Mac 上跑着多套编码代理席位：Claude 主控（owner 手选时跑额度最紧的 Fable）、干活席位（`claude2`、经 `agy` 调的 Gemini、Codex，以及不耗额度的本地 Qwen 席位 `claude4`），还有一个 Orca 中继 bot，负责给自托管 Multica 看板上的每个 issue 起一个主控会话。全局规则放在 `~/.claude/`：`rules/*.md` 每次会话必加载，skill 按需加载，`seats.py` 负责挑席位和模型，`delegate_guard.py` 是 PreToolUse hook（工具调用前拦截脚本），挡住违规启动。

2026-12-20 之前，bot 起来的每个主控从头到尾都跑 Fable，只是看子代理报告、跑命令的轮次也按 Fable 计费。只要某个步骤碰了派发或启动规则，还得整篇加载 42,847 B 的 `delegation-details/SKILL.md`。

owner 先让查一遍外部资料，随后直接拍板六条写成全局规则，不设试用期。他会靠观察接下来几个 issue 来判断效果，所以每个 issue 走到哪一步必须在看板上看得见：

1. 每个 issue 只留一个会话，看板状态只标阶段。
2. 调研阶段跑中档模型，产出简短结论并摘录原话证据。
3. 哪个阶段的规则在哪个阶段读，不一口气全加载。
4. 小改动跳过调研。
5. 清理继续绑在合并动作上，核对清理覆盖面。
6. 中小 issue 跑 Sonnet 或 Opus 主控，只在决策点或卡住时请教 Fable；大任务保持 Fable 主控。

## 候选方案

### 按状态起不同会话或 workflow handler

- 做法：把每个看板状态绑到各自的代理或 handler（`research` 跑规划代理，`in_progress` 跑实现代理，`in_review` 跑审查代理）。
- 优点：每个状态的提示词干净隔离，不用维护长会话。
- 代价：每次交接都会丢上下文，而且这套环境里一个新子代理光第一条请求平均就要花掉约 67k tokens。把一个 issue 拆成三四个会话，这笔冷启动开销就要付三四次。

### Claude Code 自带的 `/advisor`

- 做法：主控跑 Sonnet 或 Opus，开启 Claude Code 内置的 `/advisor` 命令，在难处自动升级给强模型。
- 优点：不用写自定义子代理，也不用加 hook 校验。
- 代价：Claude Code 文档（https://code.claude.com/docs/en/advisor.md ，2026-12-20 查阅）已把 `/advisor` 标为弃用，订阅版将于 2027-01-05 UTC 关闭，原文写着 "Claude Code has been optimized to run without Advisor, so we recommend choosing a single strong model with /model instead."（Claude Code 已针对无 Advisor 运行做过优化，建议直接用 `/model` 选一个强模型）。另外它每次调用都会无缓存重读整段对话记录，也没有次数上限。

### 单会话配受 guard 约束的 `advisor` 子代理

- 做法：一个 issue 保持一个主控会话，由主控自己用 `--no-start` 改看板状态；把 `delegation-details/SKILL.md` 拆成索引加按阶段单文件；启动时通过 `seats.py controller --size` 定主控模型；顾问请教走只读的 Fable `advisor` 子代理，由 `delegate_guard.py` 校验格式和次数。
- 优点：保留单会话上下文，Multica 看板能看见阶段变化且不额外触发运行，把 Fable 花费框在带原话证据的明确问题上，也不依赖即将下线的内置功能。
- 代价：多了规模分级、一次性 pick 票据、自定义看板状态，以及一套必须和 dotfiles 仓库外的 bot 启动文档保持同步的 guard 规则。

## 决定

==保持单会话、按阶段拆派发 skill，并用 `delegate_guard.py` 管住只读的 Fable `advisor` 子代理。==

顾问模式的外部依据来自 Anthropic 2026-04-09 的文章 https://claude.com/blog/the-advisor-strategy ：Sonnet 配 Opus 顾问在 SWE-bench Multilingual 上涨了 2.7 分，成本降了 11.9%，API 顾问工具每次输出约 400 到 700 tokens。按阶段拆流程和整段跑完之间，网上没有实测对照，这里的省费预期来自规则文件字节下降和 Sonnet、Opus、Fable 之间的单价差。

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

常驻文件为了放下阶段表涨了 1,270 B。只跑调研或清理的步骤现在加载不到 5.3 KB，不用再整篇读 42.8 KB。

## 规模分级、调研与顾问约定

### 规模分级

bot 读 issue 文本定规模，再跑 `seats.py controller --size <size>`：

| 规模 | 范围 | 主控模型 | 调研 |
| --- | --- | --- | --- |
| `small` | 小修或纯文档 | `sonnet` | 跳过 |
| `medium` | 单个 [[zh/Glossary/PR|PR]]、单个仓库、改动约 400 行以内（拿不准时默认此档） | `opus` | 执行 |
| `large` | 跨 [[zh/Glossary/PR|PR]]、跨仓库、涉及契约/迁移/数据模型/架构决策，或 3 个及以上并行 worker | 额度够用 `fable`，否则 `opus` | 执行 |

`seats.py controller` 先打印选中的模型，再把票据写进 `~/.claude/logs/controller-pick.json`。`delegate_guard.py` 只在 15 分钟内存在 `fable` 票据时放行 bot 的一次 Fable 启动，放行后立刻删掉票据。由主控自己再起子主控做大块工作时用 `opus`，只有 bot 能起 Fable。

### 调研阶段

读代码交给 Sonnet（`seats.py pick --task research`，席位顺序 `claude2` 优先、`agy` 次之，不用 Codex）。结论压在两页以内，分五段写回 issue：现状（带 `file:line` 和原话行）、跑过的命令、规模判断、推荐路线、待定决策。拍板的人必须先抽查其中两三条引用，因为只看摘要的强模型会基于没读过的文件做推理。

### 顾问请教

请教走单次 `Agent` 调用，目标是跑 Fable 的 `~/.claude/agents/advisor.md`（`tools: Read, Grep, Glob`，`maxTurns: 20`，`omitClaudeMd: true`）。顾问看不到主控的对话历史，guard 会拦下缺少 `Question:`、`Files:`、`Evidence:`（必须原话行，不准写摘要）任一段的请求。同一会话里问超过三次，说明这个 issue 本该定为大任务，guard 从第四次起给出提醒。

## 看板改动

自托管 Multica 工作区新增了自定义状态 `research`（显示名「调研」），创建时传 `--category started`（接口返回落为 `"category": "in_progress"`），并加入默认工作流，handler 设为 `{"handler":{"type":"none"}}`。工作区上下文里补了一句话（27,124 B 涨到 27,453 B），写明任何代理不因 issue 处于 `research` 而启动、回复或汇报。

改动前后都存了状态列表、默认工作流和工作区上下文的快照，并做了两次线上验证：

1. 取 owner 自己名下一个处于 `in_review`、已有 4 次代理运行的 issue，执行 `multica issue status <id> research --no-start` 切到 `research`。13 秒后查 `issue runs` 仍是 4 次；切换后第 17 秒用 `issue status <id> in_review --no-start` 切回；切回约 7 分半后再查，仍是 4 次。
2. 用回滚步骤文件跑干跑测试 `workflow update <id> --steps-file rollback-steps.json --map research=in_progress --dry-run`，返回：

```json
{"dry_run": true, "plan": {"affected_issues": 0, "required": [], "total_issues": 0, "unchanged": []}}
```

## 实施与审查抓出的问题

Fable 主控统筹改动：三个 Sonnet 子代理扫了 30 个仓库的指令文件，找出 2 个仓库有冲突条款、3 个只有重复；一个 Sonnet 子代理查外部文档；一个 Sonnet teammate 写 `seats.py`、`delegate_guard.py` 及测试。本地 Qwen 席位（`claude4`）这次没用上。测试收尾为 `delegate_guard: 225/225 ok`、`seats: all checks passed`。

随后一个 Opus 子代理分两轮审查了前四个提交，查出 1 处上线顺序问题和 6 个本次改动带进去的缺陷，全部在合入前修掉：

1. **拦截先于满足它的流程上线。** guard 开始拦截不带新鲜 `seats.py controller` 票据的 Fable 启动，但 bot 的启动步骤写在 dotfiles 仓库外，当前 worker 改不到。修法：写好替换文本文件 `bot-procedure-changes.md` 交由 bot 先应用，同时让 guard 的拒绝提示直接给出该跑的命令。
2. **先写文件再打印结果。** `seats.py controller` 原先先写 `controller-pick.json` 再打印模型名。在 Bash 沙箱里 `~/.claude/logs` 不可写，命令直接抛 `PermissionError`，连 `small` 档都打不出模型名。修法：先打印并 flush，再尝试写文件；遇到 `OSError` 写到 stderr，只在 `fable` 档返回退出码 1。
3. **全局单槽票据可无限复用。** 一张 `fable` 票据在 15 分钟内能放行任意次 Fable 启动。修法：放行一次后立即删除票据文件。
4. **规则写了自家 guard 会拦的做法。** 规则里写着每个主控做调研时都能起 Opus 子代理，但模型阶梯限制子代理不能高于父会话，Sonnet 主控一调就会被拦。以前主控全跑 Fable 时这条没事，一按规模分级立刻踩雷。修法：改为「在 Opus 或 Fable 主控下可用 Opus」。
5. **文档范围写宽过 guard。** 规模分级写着涵盖主控起的所有子主控，但 guard 只允许 bot 起 Fable。修法：明确主控自己起的大任务子主控跑 `opus`。
6. **hook 看不见的绕过路径。** 用 `SendMessage` 追问已结束的 advisor 会绕过三段格式检查和次数统计，因为 hook 只匹配 `Agent`，不匹配 `SendMessage`。修法：在 `advisor.md` 里明文写清边界，一问一次调用，追问必须新起一次请教。

第二轮审查还拿 `bot-procedure-changes.md` 对照 bot 真实文件（`relay.md` 和 `multica-handoff.md`），揪出几处起止落在行中的锚点（照贴会拼出 `4. 4. Before...` 和 `file::`），并补齐两处遗漏：bot 提示词模板里残存的 Opus 调研句，以及 `open-work-scan.py:82` 漏掉 `"research"` 导致孤儿扫描漏扫。修完后再 fast-forward 到 `main`。

收尾还有个小插曲：跑完测试后主控用 `rm -rf dot_claude/scripts/__pycache__` 清未追踪的 `.pyc`，连带删掉了一个已在 git 追踪里的 `flash_client.cpython-314.pyc`；`git status --short` 立刻亮出 ` D`，用 `git checkout --` 恢复了。

## 不做范围（YAGNI）

- 不设试用期：owner 决定直接上线六条规则，靠真实 issue 检验。
- 不做按状态自动触发：Multica 的 `research` 步骤保持 `{"handler":{"type":"none"}}`，看板只展示阶段，不自动起会话。
- 不给 `SendMessage` 另挂 advisor hook：追问走新请教写成规则边界，不加第二条 hook 路径。

## 教训与小技巧

- 只要改动了会话或主控的模型档位，就要把所有规则和提示词按模型阶梯 guard 重新核一遍；guard 新增前置条件时，调用方流程必须同步上线或给出明确先后顺序（[[zh/Agents/rule-and-guard-changes-recheck-callers|规则与 guard 变更要回查调用方]]）。
- 既打印结果又往磁盘记状态的 CLI 必须先打印再写盘，沙箱拦住写入时只读 stdout 的调用方才不会被连带弄挂（[[zh/Agents/print-result-before-writing-sandboxed-state|先输出结果再写沙箱可能拦住的状态文件]]）。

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
