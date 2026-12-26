---
type: pattern
date: 2026-06-20
tags: [debug, method]
aliases: [二分定位, 不知道哪一层坏了, 缩小排查范围, 对半切着查]
---
# 二分法定位故障

长链路上我不确定是哪一段出问题的时候，会直接从中间切开，看问题落在哪一半，再对那一半继续二分。

![在中间点观测，把前端到数据库的路径分成两半，下一次探测只查可疑段。](../Diagrams/binary-search-fault-localization.half-range.svg)

## 适用场景

- 长链路里某一环出问题，比如请求走前端 → 网关 → 服务 → DB，不知道断在哪一跳。
- 大段代码出了错，不清楚是哪一行引起的。
- 原来好的功能在某次提交以后坏了，不知道是从哪个 commit 开始的（直接用 [[zh/Glossary/bisect|bisect]]）。
- 配置或输入很长，不知道哪一段触发了 bug。

## 做法

1. 先定出两端：一头确定正常，一头确定异常。
2. 在中点加观察点，比如打日志、设断点、用 `curl` 请求中间节点，或者注释掉一半代码。
3. 判断问题落在前半段还是后半段，把正常的那一半排除。
4. 重复下去，直到范围小到一眼能看出问题。

## 原理

每次都能排除一半，所以 N 段链路大概只需 log2(N) 步。在 100 个 commit 里找出是哪个改坏的，只要 7 步，比逐个查快 1 个数量级。

## 注意与反例

用二分有个前提，故障得是单调的，也就是过了某个点以后就一直出错。要是问题时有时无，或者不能稳定复现，二分就会判断错，所以我会先想办法让它稳定复现。怎么算正常、怎么算异常，前后也要用同一个标准，不然会越查越偏。

## 来源案例

- [[zh/Maps/debugging-and-design-method|debugging-and-design-method]]

## 相关

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Techniques/locating-regressions-with-git-bisect|locating-regressions-with-git-bisect]]
- [[zh/Glossary/bisect|bisect]]
