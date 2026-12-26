---
type: pattern
date: 2026-06-20
tags: [debug, method]
aliases: [日志打在哪, print 调试, 线上没法断点, 打了日志没用]
---
# 日志位置

打日志是最基本也最管用的调试手段，不过位置打错了，打了也没用。我会先打在边界上，也就是数据进出函数、调用和循环的地方，把实际的值打出来，这样就能看出数据从哪一步开始不对。

![在边界前后使用同一个请求 ID 记录日志，就能找出值在哪里发生变化。](../Diagrams/log-placement.boundary-values.svg)

## 适用场景

挂不了调试器（生产环境、异步、并发、定时任务），或者想尽快缩小嫌疑范围。

## 做法

我会先打在边界处，也就是函数出入口、跨模块或跨网络调用前后、循环进出的位置，先看数据在哪一跳开始不对。记的要是实际值，光打一句「到了这里」没用，得把关键变量的内容、类型和长度打出来，因为很多 bug 就是值跟我以为的不一样。

日志最好成对打，比如 `before X = ...` / `after X = ...`，一眼就能看出哪一步把值改坏了，其实就是换了种形式的 [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]。异步或并发场景要带上 id（request id、task id），不然日志穿插在一起，看不清因果。

顺序上从粗到细，先在几个大边界打日志，范围缩小之后再打密。

## 原理

bug 往往出在某处实际状态跟我脑子里的假设对不上。日志把假设和现实摆在一起，两边分岔的那一跳就是最可疑的地方。

## 注意与反例

查完要把临时日志删掉，或者调到 debug 级别，别污染生产日志。也别一上来就满篇打日志，我会先想好要验证哪个假设再加。

## 来源案例

- [[zh/Maps/debugging-and-design-method|debugging-and-design-method]]

## 相关

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]
