---
type: agent-lesson
date: 2026-12-20
tags: [hooks, guard, multi-agent, claude-code]
aliases: [改了守卫规则打架, 文档让做钩子不让做, 收紧权限漏改调用方, 模型档位限制]
---
# 改模型档位或收紧 guard 时，回查全部规则和调用方

**踩坑**：把主控会话从全员 Fable 改为按规模分 `sonnet`/`opus`/`fable`，同时让 `delegate_guard.py` 要求 Fable 启动前必须有新鲜的 `seats.py controller` 票据，结果合入前的 Opus 审查抓出两处脱节。第一，`rules/delegation.md` 和 bot 的提示词模板还写着每个主控都能起 Opus 子代理做调研，而模型阶梯 guard 会拦下 Sonnet 主控起 Opus。第二，guard 已经开始拦缺票据的启动，但 bot 自己的启动文档在仓库外，还没改到去跑 `seats.py controller`。

**根因**：所有会话固定跑最高档模型时，旧规则里越级的写法永远不会被触发；一旦引入低档主控，这些句子立刻变成合法入口里的非法指令。另外，PreToolUse guard 先于调用方流程收紧，会直接把线上调用方挡在下次启动之外。

**后续规则**：
- 只要改动了会话或主控的模型档位，就全局 grep 所有规则文件和提示词模板里的子代理模型名（`opus`、`fable`、`sonnet`），逐条对照模型阶梯 guard 检查。
- guard 新增前置要求（票据文件、参数或格式）时，把调用方改动放在同一次上线里，或在交付文档开头写明先改调用方，并让拒绝提示直接打出满足条件所需的命令。
- hook 覆盖不到的绕过路径（比如 hook 只盯 `Agent` 时 `SendMessage` 可以追问）直接写进规则边界。

**来源**：[[zh/Cases/Design/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor|按看板状态拆分代理阶段规则与 Fable 顾问模式]]。
