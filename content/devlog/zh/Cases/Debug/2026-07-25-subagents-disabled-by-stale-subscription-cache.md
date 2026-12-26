---
type: case-debug
date: 2026-07-25
tags: [debug, infra, claude-code]
aliases: [子代理不启动, AI 不肯开 agent, 订阅升级没生效, 重新登录就好了, 账号还显示 pro]
status: solved
---
# 本地配置都对，订阅缓存过期却让 subagent 从不主动启动

Claude Code 干活的时候可以把一部分任务交给 subagent，也就是另外启动一个代理，让它单独去做。我想知道我用的模型默认会不会这样分活，结果看下来，它从来不会主动分。在本地配置里找不到原因，不过每个会话的上下文里都有下面这段话，而且不是我写的：

```
**Do not spawn agents unless the user asks.** Each spawn starts cold and
re-derives context you already have — it's the expensive path on this plan.
```

原因是本地缓存的订阅信息过时了。我的账号是 Max，但 Claude Code 缓存的账号记录里，写的还是升级前的 `pro`。上面那段话的意思是用户没要求就不要启动代理，程序只会给 Pro 账号加。重新登录以后就好了，代码和配置都没动。

## 现象

每个会话一启动就带着这段话，不需要做什么去触发它。话里唯一的线索是「this plan」（这个套餐），说明加不加这段话，要看账号订的是哪一档。

## 排查过程

代理先怀疑是本地配置的问题。可是设置里没有跟 subagent 有关的选项，权限规则和 hook 里也没有能解释这件事的。它又拿这段话的原文去搜整个配置目录，一处都没搜到，所以这段话只可能是程序自己加的。

Claude Code 是编译好的二进制文件，不过 JavaScript 源码还以字符串的形式留在里面。一开始直接在二进制文件里搜，走了两次弯路。第一次的正则想把前面 280 个字符也一起取出来，grep 直接报错，因为它的重复次数上限是 255。第二次改成 250，命令跑满 120 秒还没跑完，就转到后台去了。后来先把里面的字符串导出成文本文件，再到文本里搜，每次几秒就有结果：

```bash
strings -n 6 2.1.220 > "$TMPDIR/cc.strings"   # 394254 lines
grep -n -B4 "Do not spawn agents unless" "$TMPDIR/cc.strings"
```

这样就查到了拼出这段话的代码：

```js
m=Aa()==="pro"?`
**Do not spawn agents unless the user asks.** ...`:""
```

启动代理的那个工具带着一段说明，只要订阅档位是 `pro`，程序就会把这段话拼到说明里。档位由另一个函数提供，它只从缓存的账号记录里读。

代理接着想直接把档位读出来，但有个 hook 专门保护凭据文件，把它拦住了。这种操作本来就该拦，所以代理只能靠推断。这段话在整个二进制文件里只出现 1 次，Max 和 Team 的分支都没有用到，所以只要会话里有这段话，就说明程序这时候认为账号是 Pro。

可我的账号是每月 $200 的 Max，两边肯定有一边不对。我有好几个账号，所以可能当时用的不是 Max 那个，也可能是升级以后，缓存里的档位一直没有更新。不管是哪种情况，都得重新登录。

我重新登录以后，代理又查了一遍。程序文件没变，但会话里那段话不见了，换成了另一条分支里的话，意思也从「不要启动代理」变成了「合适的时候就启动」：

```
Reach for this when the task matches an available agent type, **when you have independent work to run in parallel** ...
```

## 根因

程序会不会加这类话，要看两层互不相干的条件。这次出问题的是第一层，也就是从账号缓存里读出来的档位：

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

本地的配置文件全都没有问题。程序按旧的档位加上了 Pro 才有的那段话，从外面看，就是模型从来不主动分活，翻遍配置也找不到原因。

第二层条件跟订阅无关。不管是什么档位，只要模型带着 Opus 5 那套提示词，就会多出两行，告诉它用户没要求就不要启动代理和工作流。同一套提示词里还有几段，跟官方的 Opus 5 提示词指南几乎一字不差，所以这是官方自己调的，并没有针对我降级。重新登录以后这两行还在，跟预期的一样。

## 修复

重新登录就行，代码和配置都不用改。

## 经验

提示词里要是出现「this plan」「your plan」「on this tier」这类说法，就先去查程序缓存的账号信息。会这么写，说明这段话是程序按账号状态临时拼出来的，所以下次我会直接去查账号，不再接着翻配置。

先看正在跑的程序认为自己是什么账号，再去翻它的代码。这次配置全是对的，程序运行时用的状态却是错的，可以算是 [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]] 里那类问题更隐蔽的情况。那篇讲的是文件写了却没有加载，这次文件没错，也加载了，错的是程序运行时缓存的账号信息。用状态命令就能看到程序认的是哪个账号、哪个档位，所以应该先跑它。

有些值读不到，也可以推断出来。先确认某段话在整个程序里只有一条分支会生成，之后只要看到这段话，就能证明那条分支的条件成立。这次没有打开凭据文件，档位就是这样推出来的。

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
