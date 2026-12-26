---
type: case-design
date: 2026-10-26
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, playwright]
aliases: [GitHub 锁号 CI 全挂, Actions 免费额度用完, 共享 Mac mini 跑 CI, 部署密钥不放自建机, VM 内存超卖]
status: wip
publish: true
---
# 把停摆的 GitHub Actions 流水线搬到共享 Mac mini

## 背景与约束

2026-10-26，三个 [[zh/Glossary/PR|PR]] 和 `main` 的每次 CI 运行都在一步没执行的情况下就挂了，原因是我的 GitHub 账号付款失败被锁，所有 GitHub 托管的 job 全停了。测试搬到了一台 Mac mini 的 self-hosted runner 上，部署 job 没搬，到现在还在失败。

GitHub-hosted runner 是 GitHub 按分钟出租的机器，self-hosted runner 则是装在自己机器上的 GitHub runner 程序，专门接标了它 label（runner 标签）的 job。

仓库是交易台应用 `kairotrade-desk`，前端用 Vite，API 用 Go。CI 分两个 tier，也就是两组起了名字的测试集，pull request 跑 smoke tier，推 `main` 跑 full tier。

账号被锁，最先表现出来的是看不出原因的失败：

```text
run fails in 1 to 3 seconds, zero steps executed
```

一步都没跑，说明根本没碰到代码，毛病在账号上。GitHub 给的锁定原因是：

```text
recent account payments have failed or your spending limit needs to be increased
```

看一下 10 月的用量，就知道免费额度是怎么烧完的：

| 项目 | 数值 |
| --- | --- |
| 10 月运行次数 | 305 |
| pull request 运行 | 200 次，2020 分钟 |
| push 运行 | 105 次，1908 分钟 |
| 免费额度 | 每月 2000 分钟 |
| 一次 PR 运行，smoke tier | 11 min，其中 [[zh/Glossary/Playwright\|Playwright]] 196 个测试 6.2 min |
| 一次 `main` push，full tier | 23 min，其中 Playwright 611 个测试 17.8 min |

光是 pull request 就把每月的免费额度用超了。

硬约束有这些：

- Mac mini 是共享机器，上面已经在 OrbStack（macOS 上跑轻量 Linux 虚拟机的应用）里替另一个仓库 `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` 跑着 `ci-runner` VM。那套环境的搭法、隔离和脚本见 [[zh/Cases/Design/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm|2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]]。
- 所有 OrbStack VM 共分 24 GB 的全局内存池，整机 48 GB。
- 计费问题得我自己去处理，这次收尾时还没解决。

## 候选方案

迁移方案交给了另一家厂商的 Codex 做对抗式评审，结论是 `SHIP WITH CHANGES`，提了四处改动，每处都改掉了草案里的一个做法。

### 方案 A：草案

草案是把新 runner 直接放进现有的 `ci-runner` VM，`▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` 的六个 runner 不动，连部署在内的所有 job 全搬到 Mac mini，再拿 nightly 运行顶替 `main` 的 full tier。好处是不用新开 VM，所有 job 一次搬齐。代价是两个仓库共用同一个用户和 Docker daemon，内存超卖（见下文），生产凭据落到共享机器上，`main` 也没了靠谱的 full tier 关卡。

草案原稿没留下来，这是按四处改动反推出来的。

### 方案 B：评审后方案

| 改动 | 内容 |
| --- | --- |
| 1 | 不共用 `ci-runner`，新开独立 VM `kairo-ci`，配独立用户和独立 Docker |
| 2 | `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` 六个 runner 历史内存峰值 3.6、5.2、3.6、5.3、0.2、5.5 GB，超卖了 24 GB 池；砍到 2 个并设上限 |
| 3 | `deploy`、`vercel-settings` 和 `vercel` 留在 GitHub 托管 runner，生产凭据不上 Mac mini |
| 4 | `main` 保留 full tier；nightly 连挂两晚，当不了关卡 |
| 其他 | `workers` 保持 2，留着 `integration/**` 触发器，`cancel-in-progress` 只对 pull request 开 |

`cancel-in-progress` 是一项 concurrency（并发控制）配置，同组来了新运行就取消还在跑的旧运行。只对 pull request 开，推 `main` 的运行就不会跑到一半被取消掉。

## 决定

我选了方案 B，测试跑在 Mac mini 的专用 VM 上，部署留在 GitHub 托管 runner，`main` 保留 full tier。

拍板看的是内存和凭据。实测峰值超卖了 24 GB 的共享池，所以 runner 数得按峰值来定。部署留在托管 runner 上，生产凭据就不用放到 Mac mini 上。

改动 3 的代价在之后记下的两次 `main` 运行里都看得到，deploy job 还依赖 GitHub 计费，账号修好之前会一直失败。

![验证在 Mac mini 虚拟机运行，部署留在 GitHub 托管运行器并因计费锁定而失败。](../../Diagrams/2026-10-26-self-hosted-ci-on-shared-mac-mini.lanes.svg)

## 模块划分

改完后的 Mac mini：

| 范围 | Runner 数 | CPU | 内存 |
| --- | --- | --- | --- |
| OrbStack 全局池（整机：18 核，48 GB） | 3 | 10 核 | 24 GB |
| `kairo-ci`（Ubuntu 26.04 arm64，用户 `kairo`，runner `kairo1`，label `kairo-mac-mini`） | 1 | 4 | 8 GB |
| `ci-runner`（`▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`；留 `r1`、`r2`，停 `r3` 到 `r6`） | 2 | 4 | 12 GB |
| Docker 基础设施（postgres、redis、mongo、mysql、团队 bot） | 0 | 2 | 3 GB |

`kairo-ci` 有自己的用户和 Docker，两个仓库在这两样上都不再共用，靠 VM 隔开了。

## 数据流

测试 job 是 [[zh/Glossary/PR|PR]] #110（claude2 写的，合并为 `51ff5c3`）迁过去的，在 `kairo1` 上跑了四次才顺：

| 运行 | 提交 | 结果 | verify 耗时 | 原因 |
| --- | --- | --- | --- | --- |
| `40448801349` | `acbc0bc` | 失败 | 47 s | `setup-python` 装的解释器在测试子进程里缺 `LD_LIBRARY_PATH` |
| `40449760584` | `289d076` | 通过 | 4 min 24 s | venv 改用机器自带 Python 3.14 |
| `40450404304` | `0f03ee6` | 失败 | 6 s | 仓库 `.cache/go-mod` 只读，checkout 在保留的工作目录里删不掉它 |
| `40450640862` | `a3451f8` | 通过 | 4 min 37 s | Go 缓存迁到 `$HOME/.cache/kairo-go` |

第二次失败踩到的是 self-hosted runner 的特性，工作目录会跨次保留，GitHub 托管 runner 每次从空白开始，`kairo1` 上一次跑完剩下什么就还是什么。第一次失败出在 `setup-python` 装的解释器上，它在这台机器的测试子进程里跑不起来，换成机器自带的 Python 就好了。

## main 上的回归

迁完以后，`main` 第一次跑 full tier 就查出 11 个失败，都是 CI 锁住那段时间放进来的回归（regression，新改动把原本正常的功能弄坏了）。

```text
618 passed, 11 failed, 5.2 min
```

源头是 PR #108，它当天早些时候合并，当时所有 Actions 运行都是零步骤就失败。#108 把搜索表单挪进了自选股面板，页面上就有了两个 label 都叫「股票代码」的输入框。另外还有三条交易笔记测试，它们的 fixture 对 `/api/bars` 返回了 503。

PR #111（Codex 写的，合并为 `8cbca84`）把这两处修了。产品上的改动只是一处改名，加入自选的输入框改叫「添加自选代码」/ "Symbol to add to watchlist"。

| 检查 | 结果 |
| --- | --- |
| 本地，改动的五个测试文件 | 87 个通过 |
| 本地，full tier | 630 个通过，3 个跳过 |
| 单元测试 | 218 个通过 |
| `tsc` | 通过 |
| `kairo1` 上的 PR CI | verify 通过，212 s |
| 合并后 `main` 的 full tier，运行 `40453063622` | verify 通过，313 s；Playwright 630 个通过，用时 4.1 min；Go 覆盖率 82.3% |
| 同一运行里的 `deploy` job | 2 s 内失败（计费锁定） |

## 前后耗时

| 运行 | Runner | 耗时 |
| --- | --- | --- |
| PR，smoke tier，迁移前 | GitHub 托管 | 11 min（整次运行） |
| `main`，full tier，迁移前 | GitHub 托管 | 23 min（整次运行）；Playwright 611 个测试 17.8 min |
| PR #111 | `kairo1` | verify 212 s |
| #111 之后的 `main`，运行 `40453063622` | `kairo1` | verify 313 s；Playwright 630 个测试 4.1 min |
| PR #113（2026-10-27） | `kairo1` | verify 3 min 25 s |
| #113 之后的 `main`，运行 `40475446872` | `kairo1` | verify 5 min 12 s；Playwright 639 个测试 4.1 min |

迁移前记的是整次运行，迁移后只记了 verify job，两边不完全对得上。Playwright 这一项可以直接比，full tier 从 17.8 min 降到 4.1 min，测试还多了。

2026-10-27，运行 `40475446872` 的 `deploy` job 照旧因为计费锁定在 2 s 内失败。那次只改了前端，发出去的东西不用等这个 job。

## 不做的事（YAGNI）

YAGNI 是 You Aren't Gonna Need It，眼下用不上的就不做。

GitHub 计费没在这次修，这一步得我自己作为账号所有者去办。修好之前，生产上的 Go API 停在 `4f579e6`，前端用 Vercel CLI 手动发。

nightly 的 Playwright 步骤也没动。它在 GitHub 上连挂了两晚，在 `kairo1` 上的首跑排在下一个 03:00 UTC，是这次收尾之后的事了。

## 经验与技巧

一次运行要是 1 到 3 秒就挂、一步都没执行，那它根本没跑到代码，我会先查账号和计费，再去读 workflow。

runner 数量要拿实测内存峰值对着共享池来定。`▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` 六个 runner 的峰值超卖了 24 GB 的池子，最后换成了两个带上限的 runner。

部署 job 和它手里的生产凭据，我会留在 GitHub 托管 runner 上，不放到共享的 self-hosted 机器。代价是还得依赖托管计费，这次表现出来就是 deploy 在 2 s 内失败。

本身就在挂的关卡顶替不了别的关卡。nightly 已经连红了两晚，所以 `main` 的 full tier 留着。

CI 停摆的时候照常合代码，会攒下一批 [[zh/Glossary/regression|regression]]。CI 一恢复，头一件事就该跑 full tier，这次一跑就从之前那一个 PR 里扫出 11 个失败。

self-hosted runner 的工作目录是跨次保留的，所以工具缓存要放在 `$HOME` 下，别放在 checkout 里面，解释器也优先用机器自带的，少用 setup action 现解压出来的那套。

## 相关

- [[zh/Cases/Design/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm|2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]]（同一台 Mac mini 上更早的 `ci-runner` VM）
- [[zh/Glossary/CI-CD|CI/CD]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/Playwright|Playwright]] · [[zh/Glossary/regression|regression]] · [[zh/Glossary/e2e|e2e]]
