---
type: pattern
date: 2026-06-20
tags: [debug, method]
aliases: [日志打在哪, print 调试, 线上没法断点, 打了日志没用]
---
# 日志位置

打日志是最基本也最管用的调试手段，不过打错了位置就一点用都没有。我会先打在边界上，也就是数据进出函数、调用和循环的地方，把实际的值打出来，这样就能看出数据从哪一步开始不对。

![在边界前后使用同一个请求 ID 记录日志，就能找出值在哪里发生变化。](../Diagrams/log-placement.boundary-values.svg)

## 适用场景

挂不了调试器的时候（生产环境、异步、并发、定时任务），或者想尽快缩小排查范围的时候。

## 做法

我会先把日志打在边界处，也就是函数的出入口、跨模块或跨网络调用的前后、循环进出的位置，看数据从哪一步开始不对。日志里要写实际的值，光打一句「到了这里」没用，得把关键变量的内容、类型和长度打出来，因为很多 bug 就是实际的值跟我以为的不一样。

日志最好成对打，比如 `before X = ...` / `after X = ...`，一眼就能看出哪一步把值改坏了，思路其实跟 [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]] 一样。异步或并发的代码里，每条日志都要带上 id（request id、task id），不然日志混在一起，看不出前因后果。

打的时候从粗到细，先在几个大的边界上打，范围缩小以后，再在那一段里多打几条。

## 原理

出 bug 往往是因为程序某个地方的实际状态跟我想的不一样。日志打出来以后，我就能拿实际的值跟我想的去对，从哪一步开始对不上，哪一步就最可疑。

## 注意与反例

查完要把临时日志删掉，或者调到 debug 级别，免得生产日志里混进一堆没用的内容。也别一上来就到处打日志，我会先想好要验证哪个猜测再加。

## 来源案例

- [[zh/Maps/debugging-and-design-method|debugging-and-design-method]]

## 相关

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]
