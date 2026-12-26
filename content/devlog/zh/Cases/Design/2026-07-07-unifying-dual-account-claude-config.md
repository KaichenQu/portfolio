---
type: case-design
date: 2026-07-07
tags: [design, infra, claude-code, chezmoi, security]
aliases: [两个账号配置, claude 配置用软链接, hook 从来没触发, 清理没用的 agent, 两套配置对不上]
status: solved
---
# 两个 Claude 账号的配置归并与失效 hook 清理

## 背景与约束

我让 Claude 把 Claude Code 的两套配置从头审一遍，找出该改的地方。这两套是两个账号的，claude1 用 `~/.claude`，claude2 用 `~/.claude-account2`，靠 `.zshrc` 里的 alias 切换 `CLAUDE_CONFIG_DIR`。查下来最严重的是两条手写的拦截 hook 从来没生效过，因为它们去读一个根本不存在的环境变量，另外两个账号各留了一整套配置副本，已经对不上了。后来的处理是把拦截规则重写，让 claude2 用符号链接指向 claude1 的共享内容。

按严重程度排，查出来的问题是这些：

1. 两条手写的 PreToolUse guard hook（工具调用前拦一道的脚本）一次都没生效过。settings.json 里拦 `.env` 写入和 `rm -rf /` 的 hook 都去读环境变量 `$CLAUDE_TOOL_INPUT`，可是 Claude Code 根本没提供这个变量，hook 的输入只走 stdin JSON。变量是空的，grep 匹配不上，退出码 0，调用就悄悄放行了，看着一切正常。
2. 13 条 claudekit hook 里有 9 条执行记录是 0。`~/.claudekit/logs/hook-stats.json` 里只有 file-guard 和 3 条 Stop hook 的记录，6 条 PostToolUse `*-changed` 和 3 条 `*-project` 从来没跑出过有效逻辑，可每次 edit 和 stop 照常拉起进程空转。
3. 状态文件分裂成了两份。`~/.claude.json`（mtime 6-25）和 `~/.claude/.claude.json`（当天还在写）同时存在，alias 启动写后者，IDE 和直接启动写前者，所以 tradingview [[zh/Glossary/MCP|MCP]] 只在 claude1 的 alias 会话里看得到。
4. key 的明文渲染进了权限 644 的 `.zshrc`。[[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]] 那次是在模板里用 `{{ include "encrypted_secrets.sh.age" | decrypt -}}` 内联解密的，源仓库里是密文，apply 以后明文就写进了人人可读的 `.zshrc`，任何读 `.zshrc` 的进程都能看到，Claude 自己也能。
5. 两个账号各留了一套完整副本，而且已经分岔了。agents/、commands/、scripts/、skills/ 和 CLAUDE.md 全有两份，光 agents 就有 40 多个文件不一致，account1 留着 `model: sonnet` frontmatter，account2 把它去掉了。
6. 每个会话都要注入 42 个 agent 和 73 个 skill 的说明，里面有十几个不相干的领域专家（kafka、mongodb、webpack 等）和 12 个互相重叠的前端「审美」skill，跟我实际在做的 Python/CV 课程和交易工具毫无关系，白白占着上下文。

## 排查要点

```bash
# hook input format: the log answers it outright
tail ~/.claude/logs/hook-debug.log
# JSON keys: ['session_id', ..., 'tool_input', 'tool_response', ...]  ← stdin JSON
```

接着让 claude-code-guide subagent 去查官方文档确认，hook 能用的环境变量里确实没有 `CLAUDE_TOOL_INPUT`，输入只走 stdin。这样两条 guard hook 怎么改也就定了。

```bash
# Dead hooks: don't guess, read the execution stats
cat ~/.claudekit/logs/hook-stats.json   # only 4 hooks have records, 9 never appear

# Split brain: compare mtimes
stat -f "%Sm %N" ~/.claude.json ~/.claude/.claude.json
# Jun 25 ... ~/.claude.json          ← IDE / bare launches still write this one
# Jul  7 ... ~/.claude/.claude.json  ← alias sessions write this one
```

明文 key 这条起初误判成了「迁移没做完」，看了 `dot_zshrc.tmpl:200` 才明白这是 6-29 方案本来就会有的结果，模板内联解密，目标文件里写出来的自然是明文。

## 共享配置的候选方案

### 方案 A：account2 用符号链接指向 account1

把 `~/.claude-account2/{agents,commands,scripts,skills,CLAUDE.md,RTK.md}` 换成指向 `~/.claude/` 的符号链接，settings.json 还是各自保留。改一处两边立刻生效，不用维护，skills 目录里也早有先例，里面的符号链接指向 `~/.agents/skills`。代价是 account2 以后不能单独定制这些内容了，不过它平时也从没单独定制过。

### 方案 B：两棵目录树都上 chezmoi 模板

好处是有版本管理，能跨机迁移。可是每次改都要 `chezmoi apply`，账号之间的差异还得写模板变量，维护起来很重，[[zh/Cases/Debug/2026-06-29-chezmoi-platform-template-breaks-decryption|2026-06-29-chezmoi-platform-template-breaks-decryption]] 那次已经证明模板一复杂是要付代价的。

### 方案 C：保留两份副本，现在手动同步一次

改动最小，但已经分岔过一次，以后照样会分岔。

## 决定

最后选方案 A，用符号链接，因为 B 维护成本太高，C 已经被眼前的分岔否定了。其余几项决定都是 Claude 用 AskUserQuestion 找我确认过的：

- subagent 模型 `CLAUDE_CODE_SUBAGENT_MODEL: haiku → sonnet`。文档证实这个环境变量的优先级高于 agent 的 `model:` frontmatter，所以设了以后所有 subagent 全走 sonnet，没法给少数几个留 haiku。
- 9 条失效的 claudekit hook 直接删掉，质量检查改成手工跑 `/validate-and-fix`。
- agent 和 skill 只归档，不删源文件。agent 从 36 → 18，挪进 `~/.claude/agents-archive/`；skill 入口从 24 → 12，删的是符号链接，源文件都还在 `~/.agents/skills/`。
- guard hook 重写。`.env` 保护改成声明式 deny 规则（`Read/Edit/Write(**/.env*)`），`rm -rf` 那条改写成读 stdin 的 `~/.claude/scripts/hooks_guard_rm.py`，正则不变，每条都拿手写的 stdin JSON 逐一验过。
- 状态文件分裂的解决办法是建 `~/.zshenv`，全局设 `export CLAUDE_CONFIG_DIR="$HOME/.claude"`，alias 照常覆盖，旧的 `~/.claude.json` 改名为 `.pre-unify.bak`。
- key 改成渲染到独立的 `~/.secrets.sh`，权限 0600，文件名刚好命中 Claude Code 默认的保护模式。`.zshrc` 只留一行 `source`，权限也 chmod 600。

## 改完后的配置读取路径

```mermaid
flowchart TB
  E["~/.zshenv<br/>CLAUDE_CONFIG_DIR=~/.claude"]
  A1["claude1 / IDE / 直接启动<br/>~/.claude（设置与状态）"]
  A2["claude2 alias<br/>~/.claude-account2（设置与状态）"]
  S["共享内容<br/>agents/ commands/ scripts/ skills/ CLAUDE.md"]
  C["chezmoi 源仓库<br/>dot_claude/ + dot_zshenv + 密文"]
  E --> A1
  A2 -- 符号链接 --> S
  A1 --> S
  C -- 管理 --> A1
  classDef fix fill:#fdd
  class E,S fix
```

## 弯路

执行到一半，权限分类器（判断一步操作要不要放行的那层检查）把 Claude 拦住了。改 settings.json 和建 `~/.zshenv` 归进了自我修改和持久化变更，理由里引了我的原话「I will tell you what to do」，我批准了计划也不算批准这两步。Claude 在 AskUserQuestion 里逐项拿到我的授权后再试，一次就过了。所以要改 Claude 自身配置或者 shell 启动文件，最好提前把授权拿清楚，别做到一半卡住。

`encrypted_secrets.sh.age` 这个文件名命中了默认保护模式，改名和 `chezmoi apply ~/.secrets.sh` 这两步 Claude 都过不了保护，只能留给我自己执行。这是保护机制在正常起作用，所以没有去绕它。

像 `~/.claude/settings.json` 这类文件本身归 chezmoi 管理（用 `chezmoi managed` 查过），改完要跑 `chezmoi re-add` 回写，不然下次 `chezmoi apply` 会把改动冲掉，算是 [[zh/Techniques/merge-old-config-before-templating|merge-old-config-before-templating]] 的变体。`.zshrc` 是例外，它由模板渲染，绝不能 re-add，只能改 `dot_zshrc.tmpl`。

## 未做事项（YAGNI）

account3（`~/.claude-account3`）没动，它有同样的副本问题，留到下次。

也没跑全量的 `chezmoi apply`，因为源模板里还有一批无关的改动没应用（eza 图标、fzf 段落重排），一起 apply 进去就超出这次的范围了。

3 把 key 还没轮换，这得我自己去做。它们在权限 644 的文件里放过一段时间，还是建议重新签发，现在和 6-29 那次一样，这个剩余风险还挂着。

按项目自动加载归档 agent 的机制也没做，要用哪个再挪回来就行。

## 经验

这次两条 guard hook 装上了却从没跑过，失效的 hook 静默退出 0，跟正常放行一模一样。靠谱的验法是看执行日志或者统计（`hook-stats.json`、debug 日志），或者手写一段 stdin JSON 传给它跑一遍，排查思路跟 [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]] 一样。

Claude Code 的 hook 只从 stdin JSON 拿输入，没有 `CLAUDE_TOOL_INPUT` 这个环境变量。下次写 hook 之前先看 debug 日志里实际收到了什么，比凭印象背文档稳妥。

声明式规则（permissions deny）够用的话就别写 hook，少起一个进程，也少一个装了却没跑的隐患。

多个账号共用配置，各自独立的 settings 加上用符号链接共享内容，维护成本最低。

## 相关

- [[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]：这次改了落地方式，从内联解密换成独立 0600 文件
- [[zh/Cases/Debug/2026-06-29-chezmoi-platform-template-breaks-decryption|2026-06-29-chezmoi-platform-template-breaks-decryption]]
- [[zh/Glossary/chezmoi|chezmoi]] [[zh/Glossary/age|age]] [[zh/Glossary/MCP|MCP]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|verify-hooks-fire-before-trusting-them]]
