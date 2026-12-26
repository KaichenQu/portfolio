---
type: trick
date: 2026-06-20
tags: [debug]
aliases: [先复现再改, 怎么确认修好了, 改完原样再跑一遍, 时好时坏的 bug]
---
# 修复前复现，修复后原样验证

动代码之前，我会先确认能稳定触发 bug（[[zh/Glossary/repro|repro]]）。改完再拿一模一样的步骤跑一遍，确认它确实从坏变好了。

![用完全相同的复现步骤比较两次结果，修复前出现故障，修复后同一路径恢复正常。](../Diagrams/reproduce-before-fixing-verify-after.same-steps.svg)

这步省不得，跳过了就分不清是真修好了，还是它本来就时好时坏。

## 相关

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Glossary/repro|repro]]
