---
type: trick
date: 2026-06-20
tags: [debug]
aliases: [报错堆栈怎么看, 看最后一行, 别只看第一行报错, traceback 从哪读]
---
# 堆栈跟踪的首尾阅读顺序

很多人扫一眼报错的第一行就开始猜，可是真正抛错的位置，通常是堆栈跟踪（stack trace）最底下的那一帧，上面的都是调用链。所以我会先看最后一行，找到错误是在哪里抛出来的，再往回看程序是怎么走到那里的。

![先找抛错处：Python 把它排在调用帧末尾，JavaScript 排在调用帧开头。](../Diagrams/read-the-last-stack-trace-line-first.trace-order.svg)

Python 的堆栈越往下越接近根因，JS 正好相反，越往上、越靠近第一帧，就越接近抛错的位置，所以看堆栈之前要先分清它是按哪种顺序排的。

## 相关

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- 可搭配 `explain-error-k` skill，用 DeepSeek 解释错误。
