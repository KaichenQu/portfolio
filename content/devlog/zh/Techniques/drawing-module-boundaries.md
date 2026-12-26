---
type: pattern
date: 2026-06-20
tags: [design, method]
aliases: [怎么拆模块, 文件越写越大, 职责怎么划分, 服务怎么切]
---
# 模块边界

做设计的时候要把系统拆成小单元，我最在意的是边界画在哪里。我看代码会因为什么原因改动，按这个来拆，不硬套技术分层，会一起改的放在一起，不相关的分开。

![因同一原因变更的代码放在同一模块内，调用方依赖模块的公开接口。](../Diagrams/drawing-module-boundaries.reason-to-change.svg)

## 适用场景

拆模块、拆文件、拆服务都适用。如果有个文件越写越大，多半就该重新划边界了。

## 做法

每个单元，我会先说清楚三件事。

1. 它做什么，用一句话说清楚它唯一的职责。
2. 它怎么用，对外接口长什么样。
3. 它依赖什么。

然后用两条标准检验边界。第一条是别人不看实现就能看懂它做什么，做不到就说明接口没设计好。第二条是改内部实现不牵连调用方，如果牵连到了，就说明实现细节从接口漏出去了。

## 原理

边界划清楚以后，一次只需要想着一个单元，一处改动影响不到太多地方，测试起来也方便。边界划得不清楚，实现细节就会从接口漏出去，改一处往往会弄坏好几处。

## 注意与反例

我不会为「以后可能用到」提前抽象（[[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]），因为边界要跟着真实的需求来划，不能提前靠猜。不过也别拆得太细，不然单元之间就只剩胶水代码了，拆到够用就行。

## 来源案例

- [[zh/Maps/debugging-and-design-method|debugging-and-design-method]]

## 相关

- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Glossary/ADR|ADR]]
