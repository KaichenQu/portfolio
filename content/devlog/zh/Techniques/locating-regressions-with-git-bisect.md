---
type: pattern
date: 2026-06-20
tags: [debug, git, method]
aliases: [哪个提交搞坏的, 上一版还好好的, 找引入问题的提交, git 二分]
---
# git bisect 的回归定位

有个功能原来是好的，现在坏了（这种情况叫[[zh/Glossary/regression|回归]]），我会让 git 去找是哪个 commit 弄坏的。先告诉 `git bisect` 哪个 commit 是好的、哪个是坏的，它会切到正中间的那个 commit，让我判断是好是坏，然后把范围再缩小一半，直到找出第一个坏的 commit。这就是把[[zh/Techniques/binary-search-fault-localization|二分定位]]用到 git 历史上，几步就能找到。

![git 在每个中点运行同一个测试，直到报出第一个坏的提交。](../Diagrams/locating-regressions-with-git-bisect.automated-judge.svg)

## 适用场景

上一版还是好的，现在坏了，而且用命令或者固定的步骤就能判断是好是坏，这种情况就适合用它。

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

自动，如果能写出判断好坏的脚本，这样最省力：

```bash
git bisect start <bad> <good>
git bisect run <test-cmd>   # script exit code 0=good, nonzero=bad, range 1-124
git bisect reset
```

## 原理

本来要逐个去翻几百个 commit，现在只要判断大约 log2(N) 次，N 是 commit 的数量。用自动模式的话，我只要写好一条判断好坏的命令，剩下的 git 会自己跑完。

## 注意

中间要是有 commit 编译不过，就用 `git bisect skip` 跳过。另外，每次判断的结果都必须可靠，如果这个 bug 时有时无，bisect 就会指错 commit。

找到 commit 以后，我还得接着看，到底是里面的哪一行改坏的。

## 来源案例

- [[zh/Maps/debugging-and-design-method|debugging-and-design-method]]

## 相关

- [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]
- [[zh/Glossary/bisect|bisect]]
- [[zh/Glossary/regression|regression]]
- [[zh/Cheatsheets/git|git]]
