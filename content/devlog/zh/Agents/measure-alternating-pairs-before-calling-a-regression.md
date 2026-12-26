---
type: agent-lesson
date: 2026-12-25
tags: [testing, performance, verification]
aliases: [跑一次就说变慢了, 分支和主分支耗时不一样, 性能回归误判, 机器忙时测试超时]
---
# 认定回归前先交替多测

**错误**：分支和主分支各跑一次测试，某条首次渲染的测试是 7.3 s 对 2.2 s，审查就写下改动让渲染器慢了三倍。随后在同一台机器上交替跑了六对，两边都在 2.2 到 3.9 s 之间。代码一行没改，这个结论白花了一轮排查。

**根因**：每边只跑了一次，机器上还同时跑着好几个代理的测试。第一次渲染要加载一次语法高亮器，机器忙的时候那两条慢测试在主分支上也超过 5 s 的上限。

**以后的规则**：
- 认定回归之前，两边在同一台机器上交替着多测几次。
- 写结论时说明依据的是几次运行。

**来源**：[[zh/Cases/Design/2026-12-25-rewriting-seventy-notes-so-a-newcomer-can-follow-them|重写七十篇笔记，让没参与的人看得懂]]。构建产物也是同样的做法：[[zh/Agents/check-build-determinism-before-comparing-bundle-bytes|check-build-determinism-before-comparing-bundle-bytes]]。
