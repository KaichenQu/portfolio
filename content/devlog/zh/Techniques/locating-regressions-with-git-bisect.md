---
type: pattern
date: 2026-06-20
tags: [debug, git, method]
aliases: [哪个提交搞坏的, 上一版还好好的, 找引入问题的提交, git 二分]
---
# git bisect 的回归定位

原先正常的功能现在坏了（也就是[[zh/Glossary/regression|回归]]），我会让 git 去找是哪个 commit 弄坏的。给 `git bisect` 一个好的 commit 和一个坏的，它检出正中间的那个让我判断好坏，然后把范围再砍一半，直到指出第一个坏的 commit。这就是把[[zh/Techniques/binary-search-fault-localization|二分定位]]用到 git 历史上，几步就能找到。

![git 在每个中点运行同一个测试，直到报出第一个坏的提交。](../Diagrams/locating-regressions-with-git-bisect.automated-judge.svg)

## 适用场景

上一版还正常，现在坏了，而且能用命令或者固定步骤判断好坏。

## 做法

手动：

```bash
git bisect start
git bisect bad                 # current (bad)
git bisect good <old-good-commit>  # last known-good version
# git automatically checks out the midpoint; test it, then:
git bisect good   # or bad
# repeat until it reports the first bad commit
git bisect reset  # done, back to the original branch
```

自动，能写出判断好坏的脚本时最省力：

```bash
git bisect start <bad> <good>
git bisect run <test-cmd>   # script exit code 0=good, nonzero=bad, range 1-124
git bisect reset
```

## 原理

本来要逐个翻几百个 commit，现在只要判断大约 log2(N) 次。用自动模式的话，我只要写好一条判断好坏的命令，剩下的它自己跑完。

## 注意

中间个别 commit 编不过的话，用 `git bisect skip` 跳过。判断必须稳定，故障时有时无的话，bisect 会指错 commit。

找到 commit 也只是第一步，后面还要看清里面到底是哪一行改坏了。

## 来源案例

- [[zh/Maps/debugging-and-design-method|debugging-and-design-method]]

## 相关

- [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]
- [[zh/Glossary/bisect|bisect]]
- [[zh/Glossary/regression|regression]]
- [[zh/Cheatsheets/git|git]]
