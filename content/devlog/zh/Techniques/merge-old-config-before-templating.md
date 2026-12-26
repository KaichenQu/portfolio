---
type: trick
date: 2026-06-29
tags: [infra, chezmoi]
aliases: [init 覆盖配置, 模板化前先搬旧配置, 手写配置丢了, 改成模板生成]
---
# 手写配置迁入模板

有些工具的配置原先是手写的，后来改成用模板生成，比如给 [[zh/Glossary/chezmoi|chezmoi]] 加上配置模板。第一次生成的时候，工具会用模板的输出把整个文件覆盖掉，模板里没有的内容就都没了，而手写的文件通常又没进 git，丢了就找不回来。

所以动手之前，我会先把旧的手写配置逐段搬进模板，加密块、源路径、各种开关都别漏。

![第一次生成完全按模板来，所以旧配置的每一段都要先放进模板。](../Diagrams/merge-old-config-before-templating.first-generation.svg)

## 参考

- chezmoi 的模板文件是 `.chezmoi.toml.tmpl`，第一次 `chezmoi init` 就会覆盖

## 相关

- [[zh/Glossary/chezmoi|chezmoi]]
- [[zh/Cases/Debug/2026-06-29-chezmoi-platform-template-breaks-decryption|2026-06-29-chezmoi-platform-template-breaks-decryption]]
