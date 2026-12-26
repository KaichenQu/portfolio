---
type: agent-lesson
date: 2026-12-03
tags: [ci, github-actions, design, multi-agent, review]
aliases: [别自己造恢复机制, job 一直显示进行中, CI 自动重跑竞态, 先看别人怎么做]
---
# 设计任务恢复机制前先查成熟做法

**错误**：自建 CI 服务原本只有一个已知缺口：克隆机中途死掉后，GitHub 上那个 job 还会显示「进行中」约 14 分钟。主控让服务自己取消并重跑这类 workflow run（取消、60 s 后强制取消、调 `rerun-failed-jobs`、记补救文件、扫描 job），逻辑分散在好几个线程里。三轮审查每轮都在里面查出新的竞态：服务把正常跑完的 job 也「补救」了；重启后把已经转到托管 runner 的重跑取消掉；扫描失败后把真丢的 job 标成已处理。第四轮审计又列出 17 个阻塞级的交错时序。前后花了约四小时，owner 问为什么这么久。

**根因**：方案是自己琢磨出来的，没先查成熟项目怎么处理丢失的 runner。actions-runner-controller、github-aws-runners、GARM、Actuated、Cirrus/Orchard 和 myshoes 都只补 runner 容量，job 的结果交给 GitHub 判定，runner 消失约十分钟后 GitHub 会把 job 判失败。往 workflow run 里写东西的守护进程得依据滞后几秒到几分钟的 GitHub 状态做决定，必然跟这份状态赛跑。

**以后的规则**：
- 要在不归自己管的系统里取消、重试或重跑工作（workflow run、排队中的 job、别人的任务）之前，先查这个领域的成熟项目怎么做：读文档、仓库和 issue 讨论，再据此决定。
- 一出问题就查：同一机制进入第二轮修复，或者审查查出新一类竞态，就该查了，别等第三轮。查资料和手头工作并行，分给几个会话同时查。
- 优先选平淡的分工：守护进程只负责建机器、清理和上报容量，job 结果由平台判定，少数情况下由人点重跑。再加一条测试，源码里出现 run 级接口就让构建失败。
