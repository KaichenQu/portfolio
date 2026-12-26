---
type: trick
date: 2026-06-29
tags: [infra, chezmoi]
aliases: [init 覆盖配置, 模板化前先搬旧配置, 手写配置丢了, 改成模板生成]
---
# 手写配置迁入模板

有些工具的配置原先是手写的，改成模板生成之后（比如给 [[zh/Glossary/chezmoi|chezmoi]] 加 `.chezmoi.toml.tmpl`），第一次 `init` 或 `generate` 会拿模板输出直接覆写整份文件。所以动手前我会先把旧的手写配置逐段搬进模板，加密块、源路径、开关都别漏。不然第一次跑就会把原配置抹掉，而手写文件通常又没进 git，丢了就找不回来了。

![第一次 chezmoi init 完全按模板生成配置，模板必须包含所有旧配置段。](../Diagrams/merge-old-config-before-templating.first-generation.svg)

## 相关

- [[zh/Glossary/chezmoi|chezmoi]]
- [[zh/Cases/Debug/2026-06-29-chezmoi-platform-template-breaks-decryption|2026-06-29-chezmoi-platform-template-breaks-decryption]]
