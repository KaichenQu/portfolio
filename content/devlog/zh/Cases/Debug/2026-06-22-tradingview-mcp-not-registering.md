---
type: case-debug
date: 2026-06-22
tags: [debug, mcp, claude-code]
aliases: [MCP 不显示, MCP 配置写错位置, MCP 列表里没有, 加了 MCP 看不到]
status: solved
---
# 配了 tradingview MCP，`/mcp` 却找不到

我想让 Claude Code 用上跑在自己电脑上的 TradingView 服务，就手写了一份配置，然后重启会话。结果 Claude Code 的 [[zh/Glossary/MCP|MCP]] 服务列表（也就是它能调用的外部工具）里一直没有它，也不报错。

毛病出在我把配置写到了错的文件里。Claude Code 从来不读 `~/.claude/.mcp.json`，整个账号通用的服务记在另一个文件里。改用 Claude Code 自带的命令注册，配置写到了对的地方，服务就连上了。

![手写的配置没有读到，用命令注册以后写进当前账号的配置，服务才出现在列表里。](../../Diagrams/2026-06-22-tradingview-mcp-not-registering.config-read-path.svg)

## 现象

重启以后，服务面板能正常打开，列了 6 个服务，有几个是 claude.ai 的连接器，还有两个是内置的。TradingView 每次都不在里面，也没有报错。

## 原因

先看是不是文件内容写错了。JSON 合法，条目完整，命令和参数都对，所以毛病不在内容上。

接着看 Claude Code 到底读不读这个路径。Claude Code 的另一个配置文件 `~/.claude.json`，顶层没有服务列表，只在各个项目底下有一些空列表，所以整个账号通用的列表应该放在别的地方。

然后用官方命令列出已经注册的服务。第一次没跑起来，因为这台机器上 `claude` 只是个别名，敲了只会提醒你改用另外两个命令，那两个命令各对应一个账号，配置目录也是分开的。换成对的账号再跑，连接器都在，还是没有 TradingView，说明它根本没注册上。

Claude Code 把账号通用的服务记在 `.claude.json` 顶层的 `mcpServers` 字段里，这个文件在账号自己的配置目录下。文件写错了位置，它不读也不报错，看起来就跟什么都没配一样。

## 修复

用命令重新注册，写哪个文件让它自己决定：

```bash
claude1 mcp add tradingview --scope user -- node /Users/kelsonqu/mcp-servers/tradingview-mcp/src/server.js
```

它会打印改了哪个文件。之后再列一次服务，TradingView 已经显示连上了。

```
File modified: /Users/kelsonqu/.claude/.claude.json
```

还有两件事要一起做。没用的那个文件要删掉，免得以后误以为它还在生效。会话也要再重启一次，因为新工具只会加载进新会话。

## 经验

要加全局的工具配置，就用工具自带的 add 或 register 命令，因为它知道当前版本该写哪个文件、哪个字段。这次我猜了个路径手写配置，看着没毛病，其实 Claude Code 根本不读那个文件。更一般的说法见 [[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]。

同一台机器上有几个账号的话，先确认命令行用的是哪套配置。这台机器上直接敲默认命令只会看到一句提醒，想当然地用它，第一步就会卡住。

配置写了却没生效的话，要按顺序缩小范围。我会先排除格式写错，再排除路径不对，不会反复改内容碰运气。

## 参考

- 从来不读的文件：`~/.claude/.mcp.json`
- 真正在读的文件：`CLAUDE_CONFIG_DIR` 下的 `.claude.json`，这里是 `~/.claude/.claude.json`
- 两个账号：`claude1` 用 `~/.claude`，`claude2` 用 `~/.claude-account2`
- 查看已注册的服务：`claude1 mcp list`，或者在会话里用 `/mcp`

## 相关

- [[zh/Glossary/MCP|MCP]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]
- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
