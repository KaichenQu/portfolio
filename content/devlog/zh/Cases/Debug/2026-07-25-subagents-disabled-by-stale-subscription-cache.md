---
type: case-debug
date: 2026-07-25
tags: [debug, infra, claude-code]
aliases: [子代理不启动, AI 不肯开 agent, 订阅升级没生效, 重新登录就好了, 账号还显示 pro]
status: solved
---
# 本地配置都对，订阅缓存过期却让 subagent 从不主动启动

Claude Code 干活的时候可以把一部分任务派给 subagent，也就是另开的、单独干活的代理。我想确认自己的模型默认会不会这么做，结果看下来它从不主动派。本地配置里找不到原因，可每个会话的上下文里都有这么一段，还不是我写的：

```
**Do not spawn agents unless the user asks.** Each spawn starts cold and
re-derives context you already have — it's the expensive path on this plan.
```

原因是订阅记录过期了。我的账号是 Max，但 Claude Code 缓存的账号记录还停在升级前的 `pro`，而这段「用户没要求就别派代理」的话，程序只给 Pro 账号加。重新登录就好了，代码和配置都没动。

## 现象

每个会话一启动就有这段话，不用做什么特殊操作。里面唯一的线索是「this plan」（这个套餐），说明它跟着订阅档位走。

## 排查过程

代理先怀疑本地配置。设置里没有跟 subagent 有关的选项，也没有能解释它的权限规则和 hook。再拿注入的文案去搜整个配置目录，一条都没有，所以只可能来自程序本身。

Claude Code 是编译好的二进制，不过 JavaScript 源码还以字符串的形式留在里面。直接在二进制里搜走了两次弯路。第一次的正则要取前面 280 个字符，grep 直接报错，因为它的重复次数上限是 255。第二次降到 250，跑满 120 秒还没完，切进了后台。后来改成先把字符串导出到文本文件再搜，每次查询几秒就出结果：

```bash
strings -n 6 2.1.220 > "$TMPDIR/cc.strings"   # 394254 lines
grep -n -B4 "Do not spawn agents unless" "$TMPDIR/cc.strings"
```

这样就查到了拼出这段话的代码：

```js
m=Aa()==="pro"?`
**Do not spawn agents unless the user asks.** ...`:""
```

这段话会拼进「启动代理」那个工具的说明里，条件是订阅档位等于 `pro`。提供档位的那个函数，实际只从缓存的账号记录里读。

代理接着想直接读档位，但有 hook 保护凭据文件，把它拦下了，拦得对，所以只能靠推断。这段话在整个二进制里只出现 1 次，Max 和 Team 的分支都不用它，所以只要会话里有这段话，就说明程序此刻认为账号是 Pro。

可我的账号是每月 $200 的 Max，两边只能对一个。要么当前用的不是那个 Max 账号，因为我分了好几个账号在用，要么升级以后缓存的档位一直没刷新。不管哪种都得重新登录。

我重新登录以后，代理又查了一遍。二进制没变，但会话里那段话没了，换成了另一条分支的文案，从「别派」变成了「合适就派」：

```
Reach for this when the task matches an available agent type, **when you have independent work to run in parallel** ...
```

## 根因

两层互不相干的条件叠在一起，出问题的是从账号缓存里读档位的那一层：

```mermaid
flowchart TB
    A[拼接 Agent 工具说明] --> B{"Aa() 读取<br/>subscriptionType"}
    B -->|pro| C["注入限制文案<br/>除非用户要求，否则别派 agent"]
    B -->|max / team| D["注入鼓励文案<br/>有独立任务时可调用"]
    C --> E{"模型有<br/>opus_5_prompt_bundle？"}
    D --> E
    E -->|是| F["追加两行<br/>除非用户要求，否则别调 AgentTool"]
    E -->|否| G[不追加]
    H["升级 Max 后没刷新账号缓存<br/>仍是 pro"] -.提供数据.-> B
    classDef root fill:#ffdddd,stroke:#cc0000
    class H root
```

本地配置全都没错。程序按旧档位加了 Pro 专用的文案，从外面看就是模型从不主动派活，翻遍配置也找不到解释。

第二层跟订阅无关。不管什么档位，只要模型带着 Opus 5 那套提示词，就会多出两行，让它没有用户要求就别启动代理和工作流。同一套提示词里还有几段，跟官方的 Opus 5 提示词指南几乎一字不差，所以这是官方调校，不是针对我降级。重新登录以后这两行还在，符合预期。

## 修复

重新登录就行，代码和配置都不用改。

## 经验

提示词里出现「this plan」「your plan」「on this tier」这类说法，先去查缓存的身份。这种措辞说明文案是按账号状态现拼的，下次我会直接查那里，不再继续翻配置。

先看运行中的程序认的是什么，再去翻代码。这次配置全对，运行时的状态却是错的，算是 [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]] 更隐蔽的情况。那篇是文件写了没加载，这次文件和加载都对，错在运行时缓存的身份。状态命令能看到程序认的是哪个账号、哪个档位，所以应该先跑它。

读不到的值也能推断出来。先确认整个程序里只有一条分支会生成某段文案，之后看到这段文案，就能证明那条分支的条件成立。这次就是这样在没打开凭据的情况下推出档位的。

## 参考

- 查的 Claude Code 版本：2.1.220
- 缓存里的那个值：OAuth 账号记录的 `subscriptionType`
- 查程序认的账号和档位：`/status`
- 第二层条件：`opus_5_prompt_bundle`，遥测代号 `heron_brook`
- grep 的报错：`grep: maximum repetition exceeds 255`

## 相关

- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Techniques/dump-then-grep-strings-from-binaries|dump-then-grep-strings-from-binaries]]
- [[zh/Cases/Design/2026-07-25-trimming-claude-md-and-splitting-agents-index|2026-07-25-trimming-claude-md-and-splitting-agents-index]]
- [[zh/Cases/Design/2026-07-07-unifying-dual-account-claude-config|2026-07-07-unifying-dual-account-claude-config]]
- [[zh/Glossary/MCP|MCP]]
