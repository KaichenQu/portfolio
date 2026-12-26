---
type: case-design
date: 2026-07-07
tags: [design, infra, claude-code, chezmoi, security]
aliases: [两个账号配置, claude 配置用软链接, hook 从来没触发, 清理没用的 agent, 两套配置对不上]
status: solved
---
# 两个 Claude 账号的配置归并与失效 hook 清理

我有两个 Claude Code 账号，各用各的配置目录，我让 Claude 把两套配置从头审一遍，找出该改的地方。查下来最严重的是两条手写的拦截 hook 从来没生效过。这种脚本会在工具调用前先查一道，两条本来分别要拦环境变量文件的写入和删掉整个根目录的命令，可它们去读的变量根本不存在，结果什么都放行了。另外两个账号各留了一整套配置副本，已经对不上了。

后来把两条拦截重写了，第二个账号的共享内容换成指向第一个账号的符号链接，改一处两边都生效。同一轮里还删掉了空转的 hook，把 key 从谁都能读的文件里挪了出来，本地的 agent 和 skill 入口也归档了一半。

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

拦截 hook 是悄悄失效的。变量是空的，规则匹配不上，hook 以 0 退出，调用就放行了，看着一切正常。debug 日志里能看到 hook 实际收到的是标准输入里的 JSON，subagent 查官方文档也确认了这一点：

```bash
tail ~/.claude/logs/hook-debug.log
# JSON keys: ['session_id', ..., 'tool_input', 'tool_response', ...]  ← stdin JSON
```

状态文件分裂，是因为从 shell alias 启动的会话用一份，IDE 和直接启动用另一份。所以有个 MCP 服务只在第一个账号的 alias 会话里看得到。

明文 key 这条，起初误判成了「迁移没做完」。之前那次改动已经在 dotfiles 仓库里把 key 加密了，但模板是内联解密的，一应用就把明文写进目标文件，方案本来就会这样。任何读这个文件的进程都能看到，Claude 自己也能。

## 选型

两个账号怎么共享配置，有三种办法：

| | A：符号链接（选定） | B：chezmoi 模板 | C：保留副本，手动同步一次 |
| --- | --- | --- | --- |
| 好处 | 改一处两边立刻生效，不用维护，skills 目录早就是这么做的 | 有版本管理，能跨机迁移 | 改动最小 |
| 代价 | 第二个账号不能单独定制共享的部分，不过它从来没定制过 | 每次改都要应用一遍，账号之间的差异还得写模板变量 | 已经分岔过一次，以后照样会分岔 |

最后选了 A，因为 B 维护成本太高，C 已经让眼前的分岔否定了。设置文件还是两个账号各留各的。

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

其余几项决定都是 Claude 找我确认过的。agent 和 skill 只归档，不删源文件。拦删除命令的那条，匹配规则照旧，每条都拿手写的输入验过。subagent 的模型用环境变量从 Haiku 换成 Sonnet，文档证实这个变量的优先级高于 agent 自己的模型设置，所以没法给少数几个留 Haiku。

## 中途受阻

做到一半，判断操作要不要放行的那层检查把 Claude 拦住了。改 Claude 自己的设置、新建 shell 启动文件，这两步归进了自我修改和持久化变更，我批准了计划也不算批准它们。Claude 逐项拿到我的授权后再试，一次就过了。

还有两条命令要动加密的 key 文件，文件名命中了默认的保护模式，只能留给我自己执行。这是保护机制在正常起作用，所以没有去绕它。

## 遗留事项

- 3 把 key 还没轮换，这得我自己去做。它们在谁都能读的文件里放过一段时间，还是建议重新签发，这个风险现在还挂着。
- 第三个账号有同样的副本问题，这次没动。
- 没有全量应用 dotfiles，因为模板里还有一批无关的改动没应用。
- 没做按项目自动加载归档 agent 的机制，要用哪个再挪回来。

## 经验

hook 装上以后，要确认它真的在跑。失效的 hook 静默退出 0，跟正常放行一模一样，这次两条拦截就是装上了却从没跑过。看执行日志或者统计能查出来，手写一段输入喂给它也行，跟 [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]] 是同类问题。

写 hook 之前，先看它实际收到什么。Claude Code 的 hook 只从标准输入拿 JSON，先看 debug 日志比凭印象背文档稳妥。

声明式的权限规则够用，就别写 hook。少起一个进程，也少一个装了却没跑的隐患。

多个账号共用配置，设置各自独立、内容用符号链接共享，维护成本最低。

要改 Claude 自身的配置或者 shell 启动文件，提前把授权拿清楚。这次就是做到一半才卡住的。

chezmoi 管理的文件改完要写回源仓库，不然下次应用会把改动冲掉。由模板渲染出来的文件是例外，只能改模板。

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
