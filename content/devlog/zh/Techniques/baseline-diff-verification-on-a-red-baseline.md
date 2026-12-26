---
type: pattern
date: 2026-11-11
tags: [verification, refactoring, ci-cd, method]
aliases: [重构前测试就是红的, 怎么证明行为没变, 对比失败清单, 本来就有报错]
---
# 基线比对验证

我想证明一次改动没改坏东西，可动手之前就已经有检查过不了。这时候没法靠全绿来证明，所以我拿改动前的状态当基线来比：先在没改过的代码上把所有检查跑一遍，之后每个提交都跑同一个脚本，看失败的是不是还是那几项，失败得是不是一样。

![改动前后跑同样的检查，失败的项目和警告都一样，就能支持行为没变。](../Diagrams/baseline-diff-verification-on-a-red-baseline.comparison.svg)

## 适用场景

重构、清理这类不许改行为的改动，而没改过的代码在本机上就已经有红灯，比如测试失败、缺浏览器，或者沙箱里部分测试跑不起来。这时硬要求全绿，就得先修这些失败，而修失败本身就是改行为，超出了任务范围。

## 做法

1. 在基线提交上把每项检查跑一遍，各留一份日志，记下退出码和耗时。另外把比对要用的东西存下来：失败测试的名字、去掉行号的警告、构建出来的文件名和大小。
2. 每次提交后，用同一个脚本跑进新目录。脚本改过，就得重跑基线。
3. 比对交给脚本，别用肉眼看。脚本给每项检查打一行 SAME 或 DIFF：

```text
== web unit tests
web failure list SAME
== lint warnings (base new)
249 249
lint warning set SAME (line numbers ignored)
```

4. 出现 DIFF 就停下，不进下一个提交。先查清原因，然后要么撤回提交，要么证明差异是噪声。
5. 怀疑是噪声的检查，比如怕负载的测试、每次结果不一样的构建，先单独重跑，或者把基线多构建几遍，再决定差异算在改动上还是放过。

## 原理

失败的检查一样有信息量，哪些测试失败、多少条警告、构建出哪些文件都在里面，改动要是没影响行为，这些就全部不变。我比完整的失败清单，不只比退出码，因为有的提交修掉一个旧失败、又引入一个新失败，退出码仍然是 1。

## 注意与反例

比对靠不靠谱取决于基线能不能重复。信文件大小或哈希之前，我会先把基线构建三到五次，如果产物来回变，就跟基线的几种产物一起比（[[zh/Agents/check-build-determinism-before-comparing-bundle-bytes|比包体积之前先确认构建可重复]]）。比警告之前也要先去掉行号，不然文件上方一处无关改动，就会让下面的旧警告看起来像新冒出来的。

基线没跑过的检查没有对照，我会记成「基线没跑」，不把它的通过算进去。本机缺后端或者缺数据库、跑不了的检查不在覆盖范围，这一点要在结果里写明。

CI 和本地基线往哪个方向不一致都有可能。来源案例里 CI 通过了本地挂掉的测试，但改动仍以本地基线为准。

## 相关

- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Techniques/locating-regressions-with-git-bisect|locating-regressions-with-git-bisect]]
- [[zh/Glossary/CI-CD|CI-CD]]
