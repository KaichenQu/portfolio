---
type: pattern
date: 2026-07-22
tags: [pattern, git, claude-code, workflow]
aliases: [同时开两个分支, 两个终端互相串代码, 并行跑多个 Claude, 切分支影响另一个会话]
---
# git worktree 中并行的 Claude Code 会话

## 适用场景

想同时改同一个仓库的两个分支，比如在 VS Code 开两个终端，各跑一个 Claude Code 会话。挤在同一个目录里是不行的，因为单个工作目录同一时间只能检出一个分支，两边看的是同一批文件，这边一 `git checkout`，那边的工作状态就被抽走了。

![两个分支工作树共用仓库数据库，两套 CLAUDE_CONFIG_DIR 则分别隔离 Claude 会话的登录和设置。](../Diagrams/parallel-claude-code-sessions-with-git-worktrees.session-isolation.svg)

## 做法

1. 每个分支单开一个 [[zh/Glossary/worktree|worktree]]，也就是另一个工作目录，它们共用同一套 `.git`，不用重新 clone：

```bash
git worktree add ../<repo>-b2 <branch-2>   # new directory, checks out the other branch
```

两个终端各自进自己的目录跑 `claude`，互不干扰。用完删掉：

```bash
git worktree remove ../<repo>-b2
git worktree list                          # list current worktrees
```

2. 要同时跑两个账号的话，靠 `CLAUDE_CONFIG_DIR` 隔离，我这台机器已经配好了（见来源案例）：

```bash
alias claude1='CLAUDE_CONFIG_DIR=~/.claude claude'
alias claude2='CLAUDE_CONFIG_DIR=~/.claude-account2 claude'
```

第一次跑 `claude2` 走正常的浏览器登录，token 写进独立目录。之后两个终端分别跑 `claude1` 和 `claude2`，认证、设置和会话记录各自独立，不用登出切换。

## 原理

worktree 让多个工作目录共用一套 `.git` 数据库，分支、stash 和配置只存 1 份，而每个目录有自己的检出和 index（暂存区），所以文件层天然是隔开的。

Claude Code 的登录态和配置全在配置目录里，`CLAUDE_CONFIG_DIR` 指哪就用哪，两个进程指不同目录就是两个独立账号。这套机制是官方支持的，算不上临时变通。

## 注意与反例

同一个分支不能在两个 worktree 同时检出，git 会直接拒绝。`node_modules` 这类被忽略的构建产物也不共享，新 worktree 得自己跑 `pnpm install`。两边同时起 dev server 还会抢端口（如 5173），要么一边换端口，要么只起一边。

双账号并行的前提是两边配置别分岔，共用的内容我用符号链接，见来源案例。如果只是想并行、额度也够用，单账号开两个会话就行，第二个账号就是为了把额度翻倍。

## 来源案例

- [[zh/Cases/Design/2026-07-07-unifying-dual-account-claude-config|2026-07-07-unifying-dual-account-claude-config]]：claude1/claude2 alias 和 `CLAUDE_CONFIG_DIR` 隔离的由来。
- 2026-07-22 会话：为了在临时 demo 分支并行改代码做的调研，跟社区常用的 worktree 加配置目录隔离一致。
