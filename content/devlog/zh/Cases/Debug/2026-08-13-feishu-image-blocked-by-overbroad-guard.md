---
type: case-debug
date: 2026-08-13
tags: [debug, infra, docker, kimi, lark]
aliases: [飞书机器人看不了图, 机器人读不到附件, hook 误拦图片, 拦截规则写太宽, 飞书发图失败]
status: solved
---
# Feishu 群里发图，kimi 说读不了，根因是我写的 guard 规则拦得太宽

## 现象

我往 Feishu 群里发截图，机器人回：

> Sorry, I can't view this image — the media directory where the bridge stores attachments is unreadable from my runtime, so the image content never reaches me. Please send it another way: if the image is text, paste or type the text directly.

这段回复很误导人，听着像沙箱或者容器挂载出了问题，其实是我写的 guard 规则拦得太宽，一条子串规则把存附件的目录连同密钥库整棵树都封了。修法是给只读工具单独开一个 media 目录的例外。

## 复现

给 `lark-team-bot`（跑在 docker 里的 lark-channel-bridge 加 kimi）发任何图片，次次复现。纯文字正常，`.md` 附件一样读不了。

## 排查过程

1. 我先找附件实际存在哪，`lark-channel-bridge` 的 README 里有状态目录表：

   ```bash
   grep -n -A8 "附件" /opt/homebrew/lib/node_modules/lark-channel-bridge/README.zh.md
   ```

   `README.zh.md:232` 写着附件缓存在 `~/.lark-channel/profiles/<profile>/media/`。

2. 接着怀疑文件权限，快速查了一下：

   ```bash
   ls -la ~/.lark-channel/profiles/claude/media/
   ```

   目录 755、文件 644，都可读，所以不是 POSIX 权限的事。

3. 第一个弯路是我以为卡在 Claude Code 的路径边界上。media 目录在工作区 cwd 外面，`~/.claude/settings.json` 的 `additionalDirectories` 只列了 `/tmp` 和 `~/Desktop`，而且正好有个已知 issue 对得上这个症状（`anthropics/claude-code#29013`：`additionalDirectories` 不给 Read 工具授权，报 EPERM）。

   可是用 Read 读本地 media 目录里的 jpg，图片正常显示。再翻 bridge 的会话记录：

   ```bash
   grep -l "profiles/claude/media" ~/.claude/projects/-Users-kelsonqu--lark-channel-workspaces-claude-default/*.jsonl
   ```

   4 个会话里，每次 `Read` 读图都返回正常的 `tool_result`，格式是 `{"type":"image","source":{"type":"base64",...}}`。也就是说这条路一直是通的，Claude Code 这边没出问题。

4. 第二个弯路是怀疑扩展名。media 目录里混着几个 `.bin`，看着像是 bridge 认不出 MIME 类型就回退成 `.bin`，读图工具也就认不出来。

   ```bash
   cd ~/.lark-channel/profiles/claude/media && for f in *.bin; do file -b "$f"; done
   ```

   结果 3 个全是 `Zip archive data`，其实是 pptx，图片本来就是 `.jpg`，这条也排除了。

5. 于是回到最初的提示：「去看 kimi 的 docker」。前面查的都是本地的 Claude bridge，报错来自另一套：

   ```bash
   docker ps -a --format '{{.Names}}\t{{.Status}}'
   ```

   输出是 `lark-team-bot  Up 26 hours`。容器里跑着同样的 bridge，只是 agent 换成了 kimi，靠 `kimi-as-claude.mjs` 把 kimi 伪装成 `claude` 二进制，让 bridge 照常调。`Dockerfile` 配的是 `LARK_CHANNEL_HOME=/data/lark-channel` 和 `WORKDIR=/data/workspace`。

6. 然后读 guard。`kimi-guard.sh` 是 kimi 的 `config.toml` 注册的 PreToolUse hook，也就是工具调用执行前先过一遍的脚本。看 `kimi-guard.sh:72` 附近：

   ```sh
   case "$P" in
     *lark-channel*)
       block "blocked: /data/lark-channel is the bridge's encrypted keystore, ..." ;;
   ```

   一条子串规则封了整棵目录树，附件缓存 `profiles/<p>/media/` 正好就在里面。

7. 决定性的证据在 guard 日志里，它的 `block()` 会打日志：

   ```bash
   docker exec lark-team-bot sh -c 'grep media /data/kimi-guard.log | tail -3'
   ```

   ```
   2026-08-11T08:33:05Z  blocked: ... off limits
     tool_name:"Bash"  command:"ls -la /data/lark-channel/profiles/team/media/c5698cbe….jpg"
   2026-08-11T08:33:17Z  blocked: ... off limits
     tool_name:"ReadMediaFile"  path:"/data/lark-channel/profiles/team/media/c5698cbe….jpg"
   2026-08-13T19:15:53Z  blocked: ... off limits
     tool_name:"Bash"  command:"file /data/lark-channel/profiles/team/media/54b2e413….jpg"
   ```

   最后一条的时间戳对得上我刚发的图，kimi 先用 Bash 的 `file` 探测类型，被拦了就放弃了。08-11 的两条记录更完整，guard 拦下 `ls` 之后不到 12 秒它就改调正确的 `ReadMediaFile`，guard 还是给拦掉了。

## 根因

bridge 把聊天附件下进了加密密钥库所在的那棵目录树，guard 用 `*lark-channel*` 一条子串规则封了整棵树，附件也就跟着打不开。

时间线也对得上。`kimi-guard.sh` 的注释记着，2026-08-10 之前 hook 的 matcher 只有 `Bash`，Read / Write / Edit 不走 guard，图片一直能看。matcher 扩到 `Bash|Edit|Write|Read` 那天，原本写给 Bash 命令字符串的规则开始套到单个文件路径上，影响范围变了，可没人重新审一遍。

还有个细节，`ReadMediaFile` 没命中 guard 里精确匹配的 `Read|Edit|Write)` 分支，一路落到匹配整份事件 JSON 的兜底规则上被拦下。matcher 是没加锚点的正则（`new RegExp("Bash|Edit|Write|Read").test(name)`），放进了 `ReadMediaFile`，脚本里却没有分支接它。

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

改了 3 个文件，对应 commit `fff71f0` 和 `bbbfd21`。

从 `kimi-guard.sh:68` 开始，我把 `ReadMediaFile` 加进文件工具分支（核对过 kimi 二进制里的 zod schema，输入字段也叫 `path`），只给只读工具开明确的例外：

```sh
case "$TOOL:$P" in
  Read:*/lark-channel/profiles/*/media/*|ReadMediaFile:*/lark-channel/profiles/*/media/*)
    case "$P" in *..*) ;; *) exit 0 ;; esac ;;
esac
```

例外只放行 media 这一层，路径带 `..` 照样拦，`Write` / `Edit` 也照旧拦截。Bash 仍然碰不了整棵树，因为它能跑任意 shell 命令，靠分析字符串管不住，guard 的注释也是这么写的。不过拦截提示现在会指明改用 `ReadMediaFile`，因为 kimi 习惯先用 `file` 或 `ls` 试探，看到「off limits」就放弃，不提示它不会换工具。

`AGENTS.md:285` 原来写的是整棵 `/data/lark-channel` 禁读，我补上了 media 例外。文档要是不同步，kimi 读完可能连试都不试。

`entrypoint.sh` 这边顺带查了要不要做 GC（清理过期数据），结论是附件不用，kimi 的会话目录需要。

| 目录 | 增长量 | 上限 |
|-|-|-|
| `profiles/*/media/` | 6 天 1.2 MB | 有，`enforceCacheMaxBytes` 限制为 512 MB |
| `.kimi-code/sessions/` | 5 天 13 MB | 无 |

bridge 每收到附件都会执行 `cacheMaxBytes`，容量兜住了。配置里的 `cacheTtlMs: 24h` 只在解析时读过一次，后面没地方用，所以按时间清理根本没做。这项我没补，磁盘没压力，真加上反而会让「昨天那张图」读不到，不划算。

会话目录是一个会话一个、从不回收，我把清理放到了启动时：

```sh
find "$S" -mindepth 2 -maxdepth 2 -type d -name 'session_*' -mtime +30 -prune -exec rm -rf {} +
```

30 天跟 shim（那层伪装脚本）的 `.kac-tier` 标记有效期一致，过期后本来就 resume 不了，删掉的全是已经恢复不了的旧会话。镜像里没装 cron，就放在启动时跑。

跑完 `docker compose build && up -d`，在容器里直接给 guard 传测试事件验证，`ReadMediaFile` 读真实附件退出码是 0，`Read` 读密钥库配置退出码是 2，`Bash file` 查同一张图也是 2。

## 经验

agent 说「我没有权限读 X」的时候，那只是它转述的说法，不是原始报错。下次我会直接翻 hook 或 guard 日志里的拦截记录，`tool_name` 和完整的 `tool_input` 都在里面，比猜 agent 的措辞快得多。见 [[zh/Techniques/check-hook-logs-when-an-agent-claims-no-permission|check-hook-logs-when-an-agent-claims-no-permission]]。

我用路径子串写拒绝规则，等于默认整棵目录树都是敏感内容，可缓存目录和凭据共用 `HOME` 很常见，所以写规则前应该先 `ls` 看一眼目录结构。

扩大 hook matcher 覆盖的工具范围，现有规则的意思也会跟着变，原本匹配 shell 命令字符串的规则套到单个文件路径上，影响面完全是两回事。

没加锚点的 matcher 正则还会吸进意料之外的工具名，比如 `Read` 匹配到 `ReadMediaFile`。脚本里如果按精确名字分派，就会出现工具进来了却没分支接的空档。

## 相关

- [[zh/Agents/widening-a-hook-matcher-revisits-every-rule|widening-a-hook-matcher-revisits-every-rule]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|verify-hooks-fire-before-trusting-them]]
- [[zh/Techniques/check-hook-logs-when-an-agent-claims-no-permission|check-hook-logs-when-an-agent-claims-no-permission]]
- [[zh/Glossary/TTL|TTL]]
- [[zh/Glossary/GC|GC]]
- [[zh/Cases/Design/2026-07-07-unifying-dual-account-claude-config|2026-07-07-unifying-dual-account-claude-config]]
