---
type: trick
date: 2026-06-22
tags: [debug, config]
aliases: [配置写了没生效, 改了配置没反应, 配置文件路径放错, 工具不读我的配置]
---
# 磁盘上的配置与实际生效的配置

手写配置文件的时候，我会先核对工具实际读的是哪个路径、哪些字段名，然后才去查内容格式。因为就算 JSON 合法、字段名也写对了，文件还是可能放错了地方。这时候工具不会报错，只是没有任何反应，所以比格式写错更难查。

工具要是自带添加配置的命令，我就用它来生成，它知道当前版本该写在哪里。给 Claude Code 加 MCP 服务，用的是这条：

```bash
claude mcp add <name> --scope user -- <command>
```

![配置文件写得没错也可能不生效，因为工具读的是别的路径或字段。](../Diagrams/config-on-disk-is-not-config-in-effect.read-location.svg)

## 相关

- [[zh/Cases/Debug/2026-06-22-tradingview-mcp-not-registering|2026-06-22-tradingview-mcp-not-registering]]
- [[zh/Glossary/MCP|MCP]]
