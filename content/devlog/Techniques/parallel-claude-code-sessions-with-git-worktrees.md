---
type: pattern
date: 2026-07-22
tags: [pattern, git, claude-code, workflow]
aliases: [two branches same repo at once, run two agents in parallel, checkout changes other terminal]
---
# Parallel Claude Code sessions with git worktrees

## When to use

You want to work on two branches of the same repo at the same time, for example with two terminals in VS Code, each running its own Claude Code session. Doing this in one directory doesn't work, because a single working directory can only have one branch checked out at a time. Both terminals see the same files, so a `git checkout` in one of them yanks the other one's working state out from under it.

![Two branch worktrees share the repository database, and separate CLAUDE_CONFIG_DIR values keep each Claude session’s login and settings isolated.](../Diagrams/parallel-claude-code-sessions-with-git-worktrees.session-isolation.svg)

## How

1. Give each branch its own [[worktree]]. They share the same `.git`, so there's no second clone:

```bash
git worktree add ../<repo>-b2 <branch-2>   # new directory, checks out the other branch
```

Each terminal stays in its own directory and runs `claude`, and they don't interfere with each other. Clean up when you're done:

```bash
git worktree remove ../<repo>-b2
git worktree list                          # list current worktrees
```

2. To run two accounts at the same time, isolate them with `CLAUDE_CONFIG_DIR`. It's already set up on my machine (see the source case):

```bash
alias claude1='CLAUDE_CONFIG_DIR=~/.claude claude'
alias claude2='CLAUDE_CONFIG_DIR=~/.claude-account2 claude'
```

The first time `claude2` runs, it goes through the normal browser login and stores its token in a separate directory. After that I run `claude1` in one terminal and `claude2` in another, and auth, settings and session history are fully isolated, with no logging out to switch.

## Why it works

Worktrees let several working directories share one `.git` database, so branches, stashes and config exist only once, but each directory has its own checkout and index, which keeps them apart at the file level.

Claude Code's login state and config all live in the config directory, and it uses whatever `CLAUDE_CONFIG_DIR` points at. So two processes pointed at two directories are two independent accounts. This is an officially supported mechanism rather than a hack.

## Caveats / counterexamples

Two worktrees can't check out the same branch at once, and git refuses outright. Ignored build artifacts like `node_modules` aren't shared either, so a new worktree needs its own `pnpm install`. Running dev servers on both sides at once also means a fight over ports (e.g. 5173), so change the port on one side or only run one.

Running two accounts assumes their configs don't drift apart, and I share the common content through symlinks (see the source case). If you just want parallelism and aren't short on quota, one account with two sessions is enough, since the second account is there to double the quota.

## Source cases

- [[2026-07-07-unifying-dual-account-claude-config]]: where the claude1/claude2 aliases and the `CLAUDE_CONFIG_DIR` isolation come from.
- 2026-07-22 session: research for parallel edits on a temporary demo branch, which matches the common community approach of worktrees plus config dir isolation.
