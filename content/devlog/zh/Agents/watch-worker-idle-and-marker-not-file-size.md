---
type: agent-lesson
date: 2026-12-01
tags: [multi-agent, orca, shell, automation]
aliases: [子代理没写完就读了, 等报告误触发, 怎么判断任务跑完, 报告还有占位符]
---
# 守候子代理报告要看终端空闲与结束标记

**错误**：主控用 `until [ -s "$R" ]; do sleep 30; done; sleep 20` 等四路 Codex 交报告，两次都在子代理还没跑完时误触发：一份报告里还剩 14 处未填占位符（`COMMIT_TABLE`、`VERIFICATION_TABLE`、`SUPERLINE` 等），另一份只写了 29 行，完整版有 169 行。

**根因**：子代理常在半路先建好报告骨架或边跑边写。文件非空只能说明文件已创建，不能说明内容写完或当前轮次结束。

**以后的规则**：
- 守候循环同时判两个条件：终端隔 45 秒连读两次都不出现 `esc to interrupt`，且报告里已写入 brief 约定的结尾标题或完成标记（如 `Round 2`、`FINAL-REPORT-COMPLETE`）。
- 报告交给审查或集成前，先 grep 检查残留大写占位符（`^[A-Z_]{6,}$|TODO|TBD|PLACEHOLDER`），并确认子工作树 `git status --short` 干净。
