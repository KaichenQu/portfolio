---
type: case-debug
date: 2026-08-13
tags: [debug, infra, docker, kimi, lark]
aliases: [飞书机器人看不了图, 机器人读不到附件, hook 误拦图片, 拦截规则写太宽, 飞书发图失败]
status: solved
---
# Feishu 群里发图，kimi 说读不了，根因是我写的 guard 规则拦得太宽

我往飞书群里发了张截图，群里的机器人回我说看不了，因为存附件的目录在它的运行环境里读不到。纯文字没问题，文档附件也一样读不了。这个回答很误导人，听着像是沙箱或者容器挂载出了问题。

其实拦住它的是我自己写的规则。机器人每次调用工具，都要先过一遍负责拦截的脚本，我有条规则把存加密密钥的整棵目录树都封了，而聊天附件也存在这棵树里。修法是只让只读工具打开附件目录，树里别的地方照旧不许碰。在容器里测过，现在真实的附件能放行，密钥库还是拦着。

## 排查

机器人分两部分：桥接程序负责收飞书消息、存附件，AI 代理 kimi 负责回答，两个都跑在 Docker 容器里。我本地还有一套同样的桥接程序，接的代理是 Claude，我先查的是本地这套。

文件权限没问题，附件目录里的东西都可读。然后我走了两段弯路：

- 我以为是 Claude Code 限制了能读哪些目录，因为正好有个已知问题跟这个症状对得上。可是 Claude 打开本地的附件一切正常，之前 4 个会话里每次读图也都正常。
- 我又怀疑扩展名，因为有几个附件存成了通用的扩展名。结果那几个是幻灯片，图片本来就是 JPEG。

这两步查的都是本地那套，报错的却是容器里那套。容器里的拦截脚本会写日志，答案就在日志里：

```
2026-08-11T08:33:17Z  blocked: ... off limits
  tool_name:"ReadMediaFile"  path:"/data/lark-channel/profiles/team/media/c5698cbe….jpg"
2026-08-13T19:15:53Z  blocked: ... off limits
  tool_name:"Bash"  command:"file /data/lark-channel/profiles/team/media/54b2e413….jpg"
```

最后一条的时间对得上我刚发的图。代理想用 shell 命令看看这是什么文件，脚本一拦，它就放弃了。两天前那次它走得更远，shell 命令没放行，它 12 秒之内就换成了专门读图的工具，这是对的，可脚本还是给拦了。

## 原因

有条规则，只要路径里带桥接程序的目录名就拦：

```sh
case "$P" in
  *lark-channel*)
    block "blocked: /data/lark-channel is the bridge's encrypted keystore, ..." ;;
```

附件目录就在这棵树里，所以跟密钥一起封掉了。

这条规则以前没出过这种事。2026-08-10 之前，脚本只管 shell 命令，读文件不经过它，图片一直能看。后来脚本扩大到也管文件工具，从那天起，原本写给 shell 命令的规则开始套到单个文件路径上，可没人把规则重新审一遍。

脚本里还有个空档。决定哪些工具要过脚本的那条匹配，只要名字里有一部分对上就算，所以读图工具也进来了，但脚本里没有分支接它，它就一路落到了兜底规则上。

```mermaid
flowchart TB
    A["Feishu 群发图片"] --> B["bridge 下载到<br/>/data/lark-channel/profiles/team/media/"]
    B --> C["把绝对路径写进发给 kimi 的提示词"]
    C --> D["kimi 调用 ReadMediaFile"]
    D --> E["PreToolUse hook<br/>kimi-guard.sh"]
    E --> F["规则 *lark-channel*<br/>退出码 2"]
    F --> G["stderr 随工具结果返回模型"]
    G --> H["kimi 转述成运行环境读不到"]
    classDef bad fill:#c0392b,color:#fff,stroke:#922
    class F bad
```

## 修复

我把读图工具加进脚本里处理文件工具的分支，再给两个只读工具开了例外：

```sh
case "$TOOL:$P" in
  Read:*/lark-channel/profiles/*/media/*|ReadMediaFile:*/lark-channel/profiles/*/media/*)
    case "$P" in *..*) ;; *) exit 0 ;; esac ;;
esac
```

用两个点往上跳出目录的路径照样拦，写文件也照样拦。shell 命令还是完全碰不了这棵树，因为 shell 什么都能跑，靠分析字符串管不住。拦截提示里现在写明了该改用哪个工具，因为代理习惯先拿 shell 命令试探，一看到「off limits」就整个放弃。代理自己的说明文档里原来写着整棵树都不能读，我也补上了例外，不然它读完可能连试都不试。

顺便查了容器里有没有东西要清理。

| 目录 | 增长 | 上限 |
| --- | --- | --- |
| 附件 | 6 天 1.2 MB | 512 MB，桥接程序会执行 |
| 代理的会话 | 5 天 13 MB | 没有 |

附件有容量上限，但不会按时间清理，因为桥接程序配置里的过期时间只读过一次，后面没有用上。这项我没补，磁盘没压力，加了反而会读不到昨天那张图。会话从来没人回收，所以现在容器启动的时候会删掉 30 天以上的，放到那么久的会话本来也恢复不了。

## 经验

代理说自己没有权限读什么，先看拦截脚本的日志，别急着信它的说法。那句话是它转述的，日志里才有工具名和完整的输入。下次我会直接去翻日志，见 [[zh/Techniques/check-hook-logs-when-an-agent-claims-no-permission|Agent 报权限不足时的 hook 日志]]。

写规则封整棵目录树之前，先列出来看看里面有什么。我按路径里的一段字去匹配，等于把底下所有东西都当成敏感内容，可缓存和凭据放在同一个主目录下是很常见的。

拦截脚本管的工具变多，原有规则的意思也会跟着变。写给 shell 命令字符串的规则，套到单个文件路径上，管到的完全是另一回事。

匹配工具名的正则不加锚点，会放进意料之外的工具。这次 `Read` 也匹配到了 `ReadMediaFile`，而脚本后面是按精确名字分派的，于是工具进来了，却没有分支接。

## 参考

- 提交：`fff71f0` 和 `bbbfd21`
- 拦截脚本：`kimi-guard.sh`，在 kimi 的 `config.toml` 里注册成 PreToolUse hook，日志在 `/data/kimi-guard.log`
- 扩大的匹配范围：从 `Bash` 到 `Bash|Edit|Write|Read`
- 桥接程序：`lark-channel-bridge`，附件在 `profiles/<profile>/media/`
- 一开始怀疑的 Claude Code 问题：`anthropics/claude-code#29013`

## 相关

- [[zh/Agents/widening-a-hook-matcher-revisits-every-rule|widening-a-hook-matcher-revisits-every-rule]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|verify-hooks-fire-before-trusting-them]]
- [[zh/Techniques/check-hook-logs-when-an-agent-claims-no-permission|check-hook-logs-when-an-agent-claims-no-permission]]
- [[zh/Glossary/TTL|TTL]]
- [[zh/Glossary/GC|GC]]
- [[zh/Cases/Design/2026-07-07-unifying-dual-account-claude-config|2026-07-07-unifying-dual-account-claude-config]]
