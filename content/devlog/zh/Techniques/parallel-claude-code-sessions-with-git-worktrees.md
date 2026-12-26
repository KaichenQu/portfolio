---
type: pattern
date: 2026-07-22
tags: [pattern, git, claude-code, workflow]
aliases: [同时开两个分支, 两个终端互相串代码, 并行跑多个 Claude, 切分支影响另一个会话]
---
# git worktree 中并行的 Claude Code 会话

两个 Claude Code 会话没法在同一个目录里改同一个仓库的两个分支，因为一个目录同一时间只能检出一个分支。两边看的是同一批文件，这边一切分支，那边正在改的文件也跟着换掉了。

办法是每个分支单开一个 [[zh/Glossary/worktree|worktree]]，也就是另一个工作目录，它们共用同一个仓库，不用重新 clone。要是还想同时跑两个账号，就让两个账号各用各的配置目录。

![两个分支各有自己的工作目录，共用同一个仓库，两个 Claude 会话的登录和设置也各放各的配置目录。](../Diagrams/parallel-claude-code-sessions-with-git-worktrees.session-isolation.svg)

## 适用场景

想同时改同一个仓库的两个分支，比如在 VS Code 开两个终端，各跑一个 Claude Code 会话。

## 做法

1. 每个分支单开一个 worktree：

```bash
git worktree add ../<repo>-b2 <branch-2>   # new directory, checks out the other branch
```

两个终端各自进自己的目录启动 Claude Code，互不干扰。用完删掉：

```bash
git worktree remove ../<repo>-b2
git worktree list                          # list current worktrees
```

2. 要同时跑两个账号的话，用 `CLAUDE_CONFIG_DIR` 给它们指定不同的配置目录，我这台机器已经配好了（见来源案例）：

```bash
alias claude1='CLAUDE_CONFIG_DIR=~/.claude claude'
alias claude2='CLAUDE_CONFIG_DIR=~/.claude-account2 claude'
```

第二个账号头一次跑要走正常的浏览器登录，token 写进它自己的目录。之后两个终端各跑一个账号，认证、设置和会话记录各自独立，不用登出切换。

## 原理

几个 worktree 共用一套仓库数据库，分支、stash 和配置只存 1 份，而每个目录有自己的检出和暂存区，所以两边的文件不会互相影响。

Claude Code 的登录态和设置全在配置目录里，`CLAUDE_CONFIG_DIR` 指向哪个目录，它就用哪个，所以两个进程指向不同的目录，就相当于两个独立的账号。官方本来就支持这么用。

## 注意事项

同一个分支不能在两个 worktree 同时检出，git 会直接拒绝。git 忽略的文件也不共享，比如装好的依赖包，所以新 worktree 得自己装一遍。两边同时起开发服务器还会抢端口，要么一边换端口，要么只起一边。

两个账号一起用，前提是两边的配置不能越改越不一样，所以共用的内容我用符号链接，见来源案例。如果只是想并行、额度也够用，一个账号开两个会话就行，因为第二个账号只是用来把额度翻倍的。

## 来源案例

- [[zh/Cases/Design/2026-07-07-unifying-dual-account-claude-config|2026-07-07-unifying-dual-account-claude-config]]：这两个别名和分开的配置目录就是从这里来的。
- 2026-07-22 会话：为了在临时 demo 分支并行改代码做的调研，结论跟社区常用的做法一致，也就是 worktree 加上分开的配置目录。
