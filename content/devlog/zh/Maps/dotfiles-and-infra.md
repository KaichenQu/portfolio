---
type: moc
tags: [moc, infra, chezmoi, config, shell, cron, macos, security]
---
# Dotfiles 与基础设施

共 31 篇，是最大的专题，横跨 `Cases/`、`Agents/`、`Glossary/`。

![解释基础设施故障要分别核对生成配置、进程退出或网络证据，以及实际交付路径。](../Diagrams/dotfiles-and-infra.mechanism-groups.svg)

## chezmoi 与 dotfile 模板

- [[zh/Agents/config-template-overwrites-handwritten-config|config-template-overwrites-handwritten-config]]：`chezmoi init` 会用新模板重写整份配置。
- [[zh/Glossary/chezmoi|chezmoi]] · [[zh/Glossary/age|age]] · [[zh/Glossary/whitespace-trimming|whitespace-trimming]]

## Shell 静默失败

- [[zh/Agents/cron-script-silent-death-under-set-e|cron-script-silent-death-under-set-e]]：挡住这类故障的规则。
- [[zh/Agents/grep-anchor-vs-ls-trailing-slash|grep-anchor-vs-ls-trailing-slash]]：行尾锚定的正则会悄悄漏掉带修饰符的条目。
- [[zh/Glossary/pipefail|pipefail]]

## Guard 误拦

- [[zh/Agents/env-file-protection-patterns-fire-on-non-secret-operations|env-file-protection-patterns-fire-on-non-secret-operations]]：匹到文件名不等于在读秘密。
- [[zh/Agents/widening-a-hook-matcher-revisits-every-rule|widening-a-hook-matcher-revisits-every-rule]]

## 实际生效的配置

- [[zh/Agents/mcp-server-config-location|mcp-server-config-location]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|verify-hooks-fire-before-trusting-them]]

## 文件传输与签名 URL

- [[zh/Agents/check-signed-url-lifetime-before-designing-resume|check-signed-url-lifetime-before-designing-resume]]：过期后续传会直接拒绝，先看有效期再设计重试。
- [[zh/Glossary/SAS|SAS]] · [[zh/Glossary/ICP|ICP]] · [[zh/Glossary/OIDC|OIDC]]

## 公网 SSH 端点的背景扫描

公网 22 端口全天都有人撞字典。安全问题看已接受登录清单就能定论，容量问题要拿 `MaxStartups` 对照尝试速率。

- [[zh/Agents/hand-over-full-state-config-not-deltas|hand-over-full-state-config-not-deltas]]：给用户发了 `sed` 增量，对方还没建目标文件，由此提炼的教训。
- [[zh/Glossary/SSH|SSH]] · [[zh/Glossary/VPS|VPS]]

## 自托管 CI 与回退路由

- [[zh/Cases/Design/2026-10-26-self-hosted-ci-on-shared-mac-mini|2026-10-26-self-hosted-ci-on-shared-mac-mini]]：计费锁定后，测试迁到共享 Mac mini 的专用 VM；部署和凭据仍留在 GitHub 托管的 runner 上。
- [[zh/Cases/Design/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue|2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]：常驻 runner 换成三个一次一 job 的 OrbStack 克隆机，空闲槽位经仓库变量通告；自研的取消重跑补救删掉，丢失的 job 交给 GitHub 判失败；launchd 在 SIGTERM 后 60 s 杀掉服务。
- [[zh/Glossary/JIT|JIT]] · [[zh/Glossary/CI-CD|CI-CD]] · [[zh/Glossary/GC|GC]]

## 发布包与交付

- [[zh/Cases/Design/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits|2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]]：线上 555 ms 首字节里 368 ms 耗在 TCP 与 TLS 建连，前端静态资源预压 Brotli/gzip，宿主机代理在 `no-transform` 下仍对 206 分段响应二次压缩，以及 SQLite 迁移加固。
- [[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|sqlite-migrations-must-survive-rollback-and-index-drift]]：扛住回滚的幂等标志刷新与 `INDEXED BY` 索引定义对账。

## 公网主机不存高权限凭据

- [[zh/Agents/decide-credential-scope-before-writing-to-a-host|decide-credential-scope-before-writing-to-a-host]]：往主机写凭据前先写清权限范围和泄露后果等决策，并优先看能否用拉取队列彻底拿掉公网主机上的上游凭据。

