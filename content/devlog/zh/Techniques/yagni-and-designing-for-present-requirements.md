---
type: pattern
date: 2026-06-20
tags: [design, method]
aliases: [别过度设计, 以后可能用得上, 提前抽象, 先别做成可配置]
---
# YAGNI 与当前需求

YAGNI 是 You Aren't Gonna Need It 的缩写，意思是「你用不上它」。以后可能用得上的抽象、配置项和扩展点，我现在先不加。

![先直接实现第一个实际用例，等第二个实际用例出现后，再找值得共用的部分。](../Diagrams/yagni-and-designing-for-present-requirements.abstraction-trigger.svg)

## 适用场景

设计或者写代码的时候，只要冒出「先做成可配置、可插拔，以后好扩展」的念头，就拿这条原则想一想。

## 做法

- 只解决现在确实存在的需求。
- 只做一次的操作，不要硬塞进通用框架。
- 不会发生的情况，不用加错误处理，也不用加分支。
- 等第二个实际用例来了再抽象也不晚，到那时才知道合适的抽象该长什么样。

## 原理

提前做的抽象是猜出来的，很容易猜错。抽象错了比不抽象更糟，因为它没人用，却让代码更难读、更难改，后来又因为「看着挺通用」，谁也不敢动。等真有了两三个具体用例，它们有哪些共同点就看得出来了，这时候再抽象才容易做对。

## 注意与反例

按 YAGNI 办事，该做的设计还是要做，该划的模块边界（[[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]]）照样得划，要避免的是为了假想的需求提前把代码弄复杂。也有例外，要是确信某个扩展点以后一定会用到，而且到时候再改代价极高，就可以提前做，比如给面向公众的 API 做版本管理。

## 来源案例

- [[zh/Maps/debugging-and-design-method|debugging-and-design-method]]

## 相关

- [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]]
