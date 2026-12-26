---
type: moc
tags: [moc, claude-code, multi-agent, context-engineering, hooks, mcp, llm]
---
# Agent 工程

21 篇笔记，横跨 `Cases/`、`Agents/`、`Glossary/`。

![检查实际配置、钩子日志和跨面板依赖，可以识别三类不同的代理故障。](../Diagrams/agentic-engineering.control-surfaces.svg)

## 声明的配置与生效的配置

- [[zh/Agents/mcp-server-config-location|mcp-server-config-location]]：全局 MCP 配置在 `CLAUDE_CONFIG_DIR/.claude.json`，不是手写的 `.mcp.json`。

## Hook 与 guard

guard 拦得太宽，和悄悄什么都不做，从外面看一样难分辨。

- [[zh/Agents/verify-hooks-fire-before-trusting-them|verify-hooks-fire-before-trusting-them]]：hook 没跑却退出 0，看着跟正常工作一模一样。
- [[zh/Agents/widening-a-hook-matcher-revisits-every-rule|widening-a-hook-matcher-revisits-every-rule]]：扩大 matcher 会改变每条旧规则的含义。
- [[zh/Agents/env-file-protection-patterns-fire-on-non-secret-operations|env-file-protection-patterns-fire-on-non-secret-operations]]：按文件名匹配，不看访问意图。
- [[zh/Agents/npm-ci-eperm-inside-the-command-sandbox|npm-ci-eperm-inside-the-command-sandbox]]：沙箱拦的是写入，npm 却报文件归 root 所有；把缓存指到 `$TMPDIR` 下。
- [[zh/Agents/rule-and-guard-changes-recheck-callers|rule-and-guard-changes-recheck-callers]]：改主控模型档位会让旧规则里的子代理写法撞上阶梯 guard；新增 guard 前置要求要和调用方一起上线。
- [[zh/Agents/print-result-before-writing-sandboxed-state|print-result-before-writing-sandboxed-state]]：先打印并 flush 结论再写 `$HOME` 下的状态文件，避免沙箱 `PermissionError` 吞掉 stdout。
- [[zh/Agents/root-cause-a-gate-flake-instead-of-bypassing-the-gate|root-cause-a-gate-flake-instead-of-bypassing-the-gate]]：在负载下复现并修测试；不 `--no-verify`、不调大超时、不加重跑

## 上下文工程

- [[zh/Agents/trimming-config-files-needs-a-sole-copy-check|trimming-config-files-needs-a-sole-copy-check]]：删文字和去掉 `@import`，在 diff 里长得一样。

## 多 agent 协作

- [[zh/Agents/multi-agent-dead-code-deletion-needs-repo-wide-grep|multi-agent-dead-code-deletion-needs-repo-wide-grep]]：文件归属只管谁改文件，删死代码前还得全仓库搜一遍谁在用。
- [[zh/Agents/review-delegated-visual-work-by-opening-the-screenshots|review-delegated-visual-work-by-opening-the-screenshots]]：合并前先打开 `after` 文件看，再做一轮边界明确的返工。
- [[zh/Cases/Design/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits|2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]]：四个 Codex 工作树并行提速并审规则，四份独立审查撤回 3 个提交、重做 2 个，线性 cherry-pick 合入 95 个提交；`-c service_tier=ultrafast` 静默退回普通速度。
- [[zh/Agents/watch-worker-idle-and-marker-not-file-size|watch-worker-idle-and-marker-not-file-size]]：教训：守候子代理报告看终端空闲加结尾标记，别只看 `[ -s <report> ]`。
- [[zh/Cases/Design/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue|2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]：claude2 实现，Gemini、Claude Opus 和 Codex 审查；自研补救连出三轮竞态，查过成熟做法后删掉，28 + 10 条意见分流后按封闭清单复查。
- [[zh/Agents/look-up-prior-art-before-designing-job-recovery|look-up-prior-art-before-designing-job-recovery]]：教训：自己发明恢复机制之前，先查成熟项目怎么处理这类故障。

## 落在服务端而不是提示词里的约束

- [[zh/Agents/post-edit-formatter-drops-an-import-added-before-its-use|post-edit-formatter-drops-an-import-added-before-its-use]]：把两步编辑变成 `NameError` 的那个 hook。

## LLM 代理

- [[zh/Glossary/MCP|MCP]] · [[zh/Glossary/newapi|newapi]]
