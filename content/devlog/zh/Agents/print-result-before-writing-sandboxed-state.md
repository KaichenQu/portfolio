---
type: agent-lesson
date: 2026-12-20
tags: [sandbox, cli, claude-code]
aliases: [命令什么都没输出, 沙箱里写日志报错, 先打印再写盘, 权限报错没结果]
---
# 既输出结论又写状态文件的 CLI 要先打印再写盘

**踩坑**：`seats.py controller --size <size>` 先把票据写进 `~/.claude/logs/controller-pick.json`，再往 stdout 打出选中的模型名。在 Bash 沙箱里 `~/.claude/logs` 不可写，命令直接抛 `PermissionError`，连根本用不到票据的 `--size small` 也打不出任何输出。

**根因**：把只读决策输出和 `$HOME` 下的副作用写入绑在一起，沙箱一拦写路径，stdout 还没吐出来进程就挂了。

**后续规则**：
- 凡是既要打印决策又要写日志或状态文件的 CLI，先打印并 flush 结果，再尝试写盘。
- 写状态文件时捕获 `OSError`，把原因写到 stderr，只在调用方真依赖该文件时返回非零退出码（例如后续 guard 会校验票据的 `fable` 档）。

**来源**：[[zh/Cases/Design/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor|按看板状态拆分代理阶段规则与 Fable 顾问模式]]。
