---
type: case-design
date: 2026-07-07
tags: [design, infra, claude-code, chezmoi, security]
aliases: [两个账号配置, claude 配置用软链接, hook 从来没触发, 清理没用的 agent, 两套配置对不上]
status: solved
---
# 两个 Claude 账号的配置归并与失效 hook 清理

我有两个 Claude Code 账号，各用各的配置目录。我让 Claude 把两套配置从头到尾检查一遍，找出该改的地方。查出来最严重的问题是，有两条手写的拦截 hook 从来没有生效过。这种 hook 是脚本，会在工具调用之前先检查一遍，决定要不要放行。这两条，一条本来要拦对环境变量文件的写入，另一条要拦删掉整个根目录的命令，可它们读的那个变量根本不存在，结果什么都放行了。另外，两个账号各存了一整套配置，内容已经对不上了。

后来两条拦截都重写了，第二个账号里共享的内容也换成了符号链接，指向第一个账号的文件，所以改一处，两边都会生效。这次还删掉了没有实际作用的 hook，把 key 从谁都能读的文件里挪了出来，又把本地的 agent 和 skill 入口归档了一半。

## 审计结果

按严重程度排：

| 问题 | 怎么看出来的 | 处理 |
| --- | --- | --- |
| 两条拦截 hook 一次都没生效 | 它们读 `$CLAUDE_TOOL_INPUT`，Claude Code 没提供这个变量 | 一条改成权限规则，另一条改成读 stdin 的脚本 |
| 13 条 claudekit hook 有 9 条没跑出过有效逻辑 | 执行统计里只有 4 条有记录 | 删掉，质量检查改成手工跑 |
| 状态文件分裂成两份 | 一份停在 6/25，另一份当天还在写 | 全局统一指定配置目录 |
| key 的明文写在 shell 启动文件里 | 文件权限是 644 | 单独放一个文件，权限 0600 |
| 两个账号各有一整套副本 | 40 多个 agent 文件不一致 | 换成符号链接 |
| 每个会话都要加载 42 个 agent 和 73 个 skill 的说明 | 有十几个不相干的领域专家，还有 12 个互相重叠的前端 skill | 归档，agent 从 36 减到 18，skill 入口从 24 减到 12 |

## 原因

拦截 hook 失效的时候没有任何提示。变量是空的，规则什么都匹配不上，hook 就以 0 退出，把调用放过去了，看上去一切正常。从 debug 日志里能看到，hook 实际收到的是标准输入里的 JSON，subagent 去查官方文档，也确认了这一点：

```bash
tail ~/.claude/logs/hook-debug.log
# JSON keys: ['session_id', ..., 'tool_input', 'tool_response', ...]  ← stdin JSON
```

状态文件变成两份，是因为用 shell alias 启动的会话用一份，从 IDE 启动或者直接启动的会话用另一份。所以有个 MCP 服务，只有用 alias 启动第一个账号的时候才看得到。

key 是明文这个问题，一开始误以为是上次的迁移没有做完。其实那次改动已经把 dotfiles 仓库里的 key 加密了，只是模板在渲染的时候会直接解密，一应用，明文就写进了目标文件，这套方案本来就是这样。任何进程只要读这个文件就能看到 key，Claude 自己也能。

## 选型

两个账号要共享配置，有三种办法：

| | A：符号链接（选定） | B：chezmoi 模板 | C：保留副本，手动同步一次 |
| --- | --- | --- | --- |
| 好处 | 改一处两边立刻生效，不用维护，skills 目录早就是这么做的 | 有版本管理，能跨机迁移 | 改动最小 |
| 代价 | 第二个账号不能单独定制共享的部分，不过它从来没定制过 | 每次改都要应用一遍，账号之间的差异还得写模板变量 | 已经分岔过一次，以后照样会分岔 |

我最后选了 A。B 的维护成本太高，C 也不行，因为两边各留副本，现在就已经对不上了。设置文件不共享，还是两个账号各用各的。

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

其余几项决定，Claude 都找我确认过。agent 和 skill 只归档，不删源文件。拦删除命令的那条 hook，匹配规则跟以前一样，每条规则都用手写的输入验证过。subagent 用的模型，通过环境变量从 Haiku 换成了 Sonnet。文档里写明了，这个变量的优先级高于 agent 自己的模型设置，所以没办法只让其中几个继续用 Haiku。

## 中途受阻

有层检查会判断每个操作能不能执行，做到一半，它把 Claude 拦住了。改 Claude 自己的设置、新建 shell 启动文件，这两步在它看来属于自我修改和持久化的改动，我批准了整个计划，也不等于批准了这两步。后来 Claude 逐项找我要到授权，再试一次就通过了。

还有两条命令要动加密过的 key 文件，而这个文件名正好符合默认的保护规则，所以只能留给我自己执行。保护规则本来就该拦这种操作，所以没有想办法绕过去。

## 遗留事项

- 3 个 key 还没有换成新的，这件事得我自己去做。它们在谁都能读的文件里放过一段时间，最好还是重新签发，在那之前风险一直都在。
- 第三个账号也单独存了一整套配置，有同样的问题，这次没动。
- 没有把 dotfiles 整个应用一遍，因为模板里还有些跟这次无关的改动没有应用。
- 归档的 agent 不会按项目自动加载，以后要用哪个，我再把它挪回来。

## 经验

hook 装好以后，要确认它真的在起作用。失效的 hook 会不声不响地以 0 退出，看起来跟正常放行一模一样，这次的两条拦截就是装上了，却从来没有起过作用。要查的话，可以看执行日志或者统计，也可以手写一段输入喂给它试试。这跟 [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]] 是同一类问题。

写 hook 之前，先看看它实际会收到什么。Claude Code 的 hook 只能从标准输入里拿到 JSON，先看一下 debug 日志，比凭印象回忆文档可靠。

能用权限规则解决的，就不要写 hook。这样少启动一个进程，也不用担心它装上了却没有起作用。

几个账号要共用配置，维护起来最省事的做法是设置文件各用各的，其余内容用符号链接共享。

要让 Claude 改它自己的配置或者 shell 启动文件，就提前把授权说清楚，这次就是做到一半才卡在这里的。

chezmoi 管理的文件，改完要写回源仓库，不然下次应用的时候，改动就没了。由模板渲染出来的文件是例外，只能去改模板。

## 参考

- 替换其中一条拦截的规则：`Read/Edit/Write(**/.env*)`；替换另一条的脚本：`~/.claude/scripts/hooks_guard_rm.py`
- hook 执行统计：`~/.claudekit/logs/hook-stats.json`
- 两份状态文件：`~/.claude.json` 和 `~/.claude/.claude.json`，靠 `~/.zshenv` 里的 `CLAUDE_CONFIG_DIR` 统一
- subagent 的模型：`CLAUDE_CODE_SUBAGENT_MODEL`
- key：渲染到 `~/.secrets.sh`，由 `.zshrc` 用 `source` 读进来
- 把改动写回 dotfiles 源仓库：`chezmoi re-add`；`.zshrc` 只能改 `dot_zshrc.tmpl`

## 相关

- [[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]：这次把它的内联解密换成了独立的 0600 文件
- [[zh/Cases/Debug/2026-06-29-chezmoi-platform-template-breaks-decryption|2026-06-29-chezmoi-platform-template-breaks-decryption]]
- [[zh/Techniques/merge-old-config-before-templating|merge-old-config-before-templating]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|verify-hooks-fire-before-trusting-them]]
- [[zh/Glossary/chezmoi|chezmoi]] · [[zh/Glossary/age|age]] · [[zh/Glossary/MCP|MCP]]
