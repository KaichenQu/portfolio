---
type: case-design
date: 2026-10-26
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, playwright]
aliases: [GitHub 锁号 CI 全挂, Actions 免费额度用完, 共享 Mac mini 跑 CI, 部署密钥不放自建机, VM 内存超卖]
status: wip
publish: true
---
# 把停摆的 GitHub Actions 流水线搬到共享 Mac mini

2026-10-26 这天，交易台应用的自动测试（CI）每次都是几秒就挂，一步都没执行。问题不在代码。我的 GitHub 账号付款失败，账号锁了，跑在 GitHub 出租机器上的任务全停了。

测试后来搬到一台 Mac mini 上，单独开了虚拟机来跑，整套浏览器测试从 17.8 分钟降到 4.1 分钟，测试数量还多了。部署任务留在 GitHub 的机器上，这样生产环境的凭据就不用放到跟别的仓库共用的电脑上。代价是账单修好之前，部署会一直失败。搬完以后头一次跑完整测试，还查出 11 个失败，都是测试停摆那段时间混进来的。

![测试在 Mac mini 的虚拟机里跑，部署留在 GitHub 的机器上，因为账单锁定而失败。](../../Diagrams/2026-10-26-self-hosted-ci-on-shared-mac-mini.lanes.svg)

## 背景

账号锁了，最先看到的是找不出原因的失败：

```text
run fails in 1 to 3 seconds, zero steps executed
```

一步都没执行，说明根本没跑到代码，毛病出在账号上。GitHub 给的原因是：

```text
recent account payments have failed or your spending limit needs to be increased
```

每月 2000 分钟的免费额度是怎么用完的，看 10 月的用量就知道，光是 PR 就超了。

| | 10 月运行次数 | 分钟 | 跑一次 |
| --- | --- | --- | --- |
| PR，跑精简的一组测试 | 200 | 2020 | 11 min |
| 推到主分支，跑完整的一组 | 105 | 1908 | 23 min |

这台 Mac mini 本来就有人在用，上面有台虚拟机在跑另一个仓库的测试（见[[zh/Cases/Design/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm|那台虚拟机的搭法]]），里面有六个 runner，也就是专门接测试任务的程序。整机内存 48 GB，所有虚拟机共用其中的 24 GB。

## 选型

迁移方案请另一家厂商的 Codex 专门来挑毛病。它的结论是可以做，但要改四处，每处都换掉了草案里的一个做法。草案原稿没留下来，下表里草案那一列，是我按这四处改动反推出来的。

| | 草案 | 评审后（选定） |
| --- | --- | --- |
| 测试跑在哪 | 另一个仓库的虚拟机里 | 新开虚拟机，用户和 Docker 都是独立的 |
| 另一个仓库的 runner | 六个都留 | 砍到两个，限制内存 |
| 部署任务 | 也搬到 Mac mini | 留在 GitHub 的机器上 |
| 主分支的完整测试 | 用每晚的定时运行代替 | 保留 |

草案的好处是不用新开虚拟机，所有任务一次搬完。没选它，看的是内存和凭据。原有六个 runner 的内存峰值分别到过 3.6、5.2、3.6、5.3、0.2 和 5.5 GB，把共用的 24 GB 超卖了，所以留几个得按峰值来定。部署不搬，生产环境的凭据也就不用放到 Mac mini 上。

每晚的定时运行代替不了完整测试，因为它已经连着两晚失败了。

## 结果

| | 之前，在 GitHub 上 | 之后，在 Mac mini 上 |
| --- | --- | --- |
| PR | 11 min，整次运行 | 3 min 25 s 和 3 min 32 s，只算测试任务 |
| 主分支，完整测试 | 23 min，整次运行 | 5 min 12 s 和 5 min 13 s，只算测试任务 |
| 其中的浏览器测试 | 611 个，17.8 min | 639 个，4.1 min |

前两行不能严格对比，因为之前记的是整次运行，之后只记了测试任务。浏览器测试这一行可以直接比。

Mac mini 的内存现在这样分：

| | runner 数 | CPU 核数 | 内存 |
| --- | --- | --- | --- |
| 给这个应用新开的虚拟机 | 1 | 4 | 8 GB |
| 另一个仓库的虚拟机 | 2 | 4 | 12 GB |
| Docker 里的数据库和团队 bot | 0 | 2 | 3 GB |

在新机器上跑了四次才顺，其中两次失败：

- GitHub 的安装步骤装的 Python，在测试启动的子进程里跑不起来，换成机器自带的就好了。
- Go 的缓存放在检出的代码目录里，而且是只读的，下一次运行清不掉。GitHub 的机器每次都从空白开始，这台机器的工作目录却会一直留着。后来把缓存挪到了用户主目录下。

## 主分支的失败

搬完以后，主分支头一次跑完整测试，就查出了停摆期间混进来的失败：

```text
618 passed, 11 failed, 5.2 min
```

源头是当天早些时候合并的一个 PR，那会儿所有运行都是一步没执行就挂。它把搜索表单挪进了自选股面板，页面上就有两个输入框都叫「股票代码」。另外还有三条交易笔记的测试，它们的测试数据返回了 503 错误。

产品上只改了名字，加自选的那个输入框现在叫「添加自选代码」。修复合并以后，主分支的完整测试通过了，其中浏览器测试 630 个。

## 没做的事

- 账单没在这次处理，因为这一步得我自己以账号所有者的身份去办。办好之前，生产环境的 API 停在原来的版本，前端手动发布。
- 每晚的定时运行没动，它在 Mac mini 上的头一次运行排在这次收尾之后。

## 经验

运行几秒就挂、一步都没执行，先查账号和账单，再去看 workflow。这种运行根本没跑到代码。

runner 开几个，拿实测的内存峰值对着共用的内存来定。这次六个 runner 的峰值超卖了 24 GB，最后换成两个限了内存的。

部署任务和它要用的生产凭据，别放到共用的机器上。代价是部署还得靠 GitHub 的账单，这次的表现就是部署 2 s 就失败。

本身就在失败的检查，代替不了别的检查。每晚的定时运行已经连红两晚，所以主分支的完整测试留着。

CI 一恢复，头一件事就是跑完整测试。停摆的时候照常合并，会攒下一批[[zh/Glossary/regression|回归]]，也就是新改动弄坏了原来正常的功能。这次一跑，就查出之前一个 PR 带来的 11 个失败。

自己的机器跑测试，工具缓存别放在检出的代码目录里，解释器优先用机器自带的。工作目录会一直留着，这次留在里面的缓存和安装步骤装的解释器，各弄挂了一次运行。

## 参考

- 迁移：`kairotrade-desk` PR #110
- 带来 11 个失败的 PR：#108；修复：PR #111
- 后面取耗时用的 PR：#113
- Python 的失败：`setup-python`，缺 `LD_LIBRARY_PATH`
- 那三条测试失败的请求：`/api/bars`
- Go 缓存：从 `.cache/go-mod` 挪到 `$HOME/.cache/kairo-go`
- `cancel-in-progress` 只对 PR 开，推到 `main` 的运行不会跑到一半被取消

## 相关

- [[zh/Cases/Design/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm|2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm]]（同一台 Mac mini 上更早的那台虚拟机）
- [[zh/Glossary/CI-CD|CI/CD]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/Playwright|Playwright]] · [[zh/Glossary/regression|regression]] · [[zh/Glossary/e2e|e2e]]
