---
type: trick
date: 2026-06-20
tags: [debug]
aliases: [先复现再改, 怎么确认修好了, 改完原样再跑一遍, 时好时坏的 bug]
---
# 修复前复现，修复后原样验证

改代码之前，我会先确认自己能稳定地触发这个 bug（[[zh/Glossary/repro|repro]]）。改完以后，再按一模一样的步骤跑一遍，确认它真的从坏变好了。

![用完全相同的复现步骤比较两次结果，修复前出现故障，修复后同一路径恢复正常。](../Diagrams/reproduce-before-fixing-verify-after.same-steps.svg)

这一步我不会省，因为跳过的话，就分不清是真的修好了，还是这个 bug 本来就时好时坏。

## 相关

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Glossary/repro|repro]]
