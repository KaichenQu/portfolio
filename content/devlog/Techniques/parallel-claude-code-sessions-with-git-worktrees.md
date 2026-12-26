---
type: pattern
date: 2026-07-22
tags: [pattern, git, claude-code, workflow]
aliases: [two branches same repo at once, run two agents in parallel, checkout changes other terminal]
---
# Parallel Claude Code sessions with git worktrees

Two Claude Code sessions can't work on two branches of the same repo from one directory, because a directory can only have one branch checked out at a time. Both terminals see the same files, so switching branches in one of them yanks the other one's working state out from under it.

Giving each branch its own [[worktree]] solves that. It's a second working directory that shares the same repository, so there's no second clone. To run two accounts at the same time as well, point each one at its own config directory.

![Two branches each have their own working directory on one shared repository, and each Claude session has its own config directory for its login and settings.](../Diagrams/parallel-claude-code-sessions-with-git-worktrees.session-isolation.svg)

## When to use

You want to work on two branches of the same repo at the same time, for example with two terminals in VS Code, each running its own Claude Code session.

## How

1. Give each branch its own worktree:

```bash
git worktree add ../<repo>-b2 <branch-2>   # new directory, checks out the other branch
```

Each terminal stays in its own directory and starts Claude Code there, and they don't interfere with each other. Clean up when you're done:

```bash
git worktree remove ../<repo>-b2
git worktree list                          # list current worktrees
```

2. To run two accounts at the same time, give each its own config directory through `CLAUDE_CONFIG_DIR`. It's already set up on my machine (see the source case):

```bash
alias claude1='CLAUDE_CONFIG_DIR=~/.claude claude'
alias claude2='CLAUDE_CONFIG_DIR=~/.claude-account2 claude'
```

The second account goes through the normal browser login the first time it runs, and stores its token in its own directory. After that I run one account in each terminal, and login, settings and session history are fully isolated, with no logging out to switch.

## Why it works

Worktrees share one repository database, so branches, stashes and config exist only once, but each directory has its own checkout and its own staging area, which keeps them apart at the file level.

Claude Code keeps its login state and settings in the config directory, and it uses whatever directory that variable points at. So two processes pointed at two directories are two independent accounts. This is an officially supported mechanism rather than a hack.

## Caveats

Two worktrees can't check out the same branch at once, and git refuses outright. Ignored files such as installed packages aren't shared either, so a new worktree needs its own install. Running dev servers on both sides at once also means a fight over ports, so change the port on one side or only run one.

Running two accounts assumes their configs don't drift apart, and I share the common content through symlinks (see the source case). If you just want parallelism and aren't short on quota, one account with two sessions is enough, since the second account is there to double the quota.

## Source cases

- [[2026-07-07-unifying-dual-account-claude-config]]: where the two aliases and the separate config directories come from.
- 2026-07-22 session: research for parallel edits on a temporary demo branch, which matches the common community approach of worktrees plus config dir isolation.
