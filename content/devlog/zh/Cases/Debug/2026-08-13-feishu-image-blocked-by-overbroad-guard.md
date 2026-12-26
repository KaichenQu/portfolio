---
type: case-debug
date: 2026-08-13
tags: [debug, infra, docker, kimi, lark]
aliases: [飞书机器人看不了图, 机器人读不到附件, hook 误拦图片, 拦截规则写太宽, 飞书发图失败]
status: solved
---
# Feishu 群里发图，kimi 说读不了，根因是我写的 guard 规则拦得太宽

我往飞书群里发了张截图，群里的机器人回我说看不了，因为存附件的目录在它的运行环境里读不到。纯文字没问题，文档附件也一样读不了。这个回答很误导人，听着像是沙箱或者容器挂载出了问题。

其实拦住它的是我自己写的规则。机器人每次调用工具，都要先过一遍负责拦截的脚本，我有条规则不许它碰存加密密钥的那个目录，下面的子目录也一起封了，而聊天附件正好也存在这个目录下面。修法是让只读工具可以打开附件目录，密钥目录里别的地方照旧不许碰。改完在容器里拿真实的附件测过，现在能打开了，密钥库照样拦着。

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

最后一条的时间对得上我刚发的图。代理想用 shell 命令看看这是什么文件，脚本一拦，它就放弃了。两天前那次它多试了一步，shell 命令没放行以后，它 12 秒之内就换成了专门读图的工具。工具换对了，可脚本还是给拦了。

## 原因

有条规则，只要路径里带桥接程序的目录名就拦：

```sh
case "$P" in
  *lark-channel*)
    block "blocked: /data/lark-channel is the bridge's encrypted keystore, ..." ;;
```

附件目录就在桥接程序的目录下面，所以跟密钥一起封掉了。

这条规则以前没出过这种事。2026-08-10 之前，脚本只管 shell 命令，读文件不经过它，图片一直能看。后来脚本扩大到也管文件工具，从那天起，原本写给 shell 命令的规则也拿来检查单个文件路径，可没人把这些规则重新看一遍。

脚本里还有个地方没照顾到。哪些工具要过脚本，是拿工具名去匹配的，名字里有一部分对上就算，所以读图工具也进了脚本。可脚本里没有专门处理它的分支，它就一直走到最后，撞上了兜底的那条规则。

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

路径里要是用两个点往上跳出附件目录，照样会拦，写文件也照样拦。shell 命令还是完全碰不了密钥那个目录，因为 shell 什么都能跑，靠分析字符串管不住。拦截提示里现在写明了该改用哪个工具，因为代理习惯先拿 shell 命令试探，一看到「off limits」就不再试了。代理自己的说明文档里原来写着整个目录都不能读，我也补上了例外，不然它读完可能连试都不试。

顺便查了容器里有没有东西要清理。

| 目录 | 增长 | 上限 |
| --- | --- | --- |
| 附件 | 6 天 1.2 MB | 512 MB，桥接程序会执行 |
| 代理的会话 | 5 天 13 MB | 没有 |

附件有容量上限，但不会按时间清理，因为配置里虽然写了过期时间，桥接程序只读了一次，后面根本没用上。这个我没去补，因为磁盘还很宽裕，按时间清理反而会让昨天那张图读不到。代理的会话以前从来不清理，所以现在容器启动的时候会删掉 30 天以上的，反正放了那么久的会话也恢复不了。

## 经验

代理说自己没权限读某个文件，先去看拦截脚本的日志，别急着信它的说法，因为那句话是它转述的，工具名和完整的输入只有日志里才有。下次我会直接去翻日志，见 [[zh/Techniques/check-hook-logs-when-an-agent-claims-no-permission|Agent 报权限不足时的 hook 日志]]。

写规则封掉整个目录之前，先列出来看看里面都有什么。这次我只匹配路径里的一段字，等于把下面所有东西都当成了敏感内容，可缓存跟凭据放在同一个主目录下是很常见的。

拦截脚本要是多管了几种工具，原有的规则拦到的东西也会跟着变。这次的规则本来是写给 shell 命令字符串的，后来拿去检查单个文件路径，拦下来的就完全是另外的东西了。

匹配工具名的正则要是不加锚点，没想到的工具也会匹配上。这次 `Read` 把 `ReadMediaFile` 也匹配进来了，可脚本后面是按完整的名字分情况处理的，结果这个工具进了脚本，却没有哪个分支管它。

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
