---
type: trick
date: 2026-06-22
tags: [debug, config]
aliases: [配置写了没生效, 改了配置没反应, 配置文件路径放错, 工具不读我的配置]
---
# 磁盘上的配置与实际生效的配置

手写配置文件的时候，我会先核对工具实际读的是哪个路径、哪些字段名，然后才去查内容格式。因为文件就算 JSON 合法、字段名也对，只要放错了路径，工具也不会报错，只是悄悄地什么都不做，这比格式写错更难查。能用工具自带的 `add`、`init`、`register` 这类命令生成配置就用它，它知道当前版本该写在哪里。

![先核对工具实际读取的路径和字段，就能解释为何有效的手写 MCP JSON 没有生效。](../Diagrams/config-on-disk-is-not-config-in-effect.read-location.svg)

```bash
claude mcp add <name> --scope user -- <command>
```

## 相关

- [[zh/Cases/Debug/2026-06-22-tradingview-mcp-not-registering|2026-06-22-tradingview-mcp-not-registering]]
- [[zh/Glossary/MCP|MCP]]
