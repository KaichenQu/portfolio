---
type: case-design
date: 2026-12-03
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, launchd, multi-agent, review]
aliases: [CI 省钱, 自建 CI 机器, 每个任务一台新虚拟机, 别自己造补救机制, 审查老是查出新竞态]
status: solved
publish: true
---
# 一次一个 job 的 OrbStack 克隆 CI，与删掉的自动补救

2026-12-03，私有仓库里最花钱的几项自动检查搬回了我自己的 Mac mini。这些检查之前跑在 Ubicloud 上，这家公司专门给 GitHub Actions 提供托管机器。现在每个 job 都在 OrbStack 里拿到一台全新的 Linux 机器，从备好的模板克隆出来，用完就删。拿最近 150 次运行模拟，每月约省 $69。

我要的东西两小时就做完了，后面约四小时花在我没要的东西上：主控代理自己加了自动补救，克隆机中途死掉，就把整次运行取消再重跑，结果连着三轮审查都在里面查出新的时序 bug。我问为什么这么久，主控才去查 actions-runner-controller 这类项目怎么处理丢失的机器，没有一家会去动那次运行。补救随之删掉，现在服务只删机器，由 GitHub 判 job 失败，再由人在 Ubicloud 上重跑。

![有补救的时候，服务自己猜 job 丢了再重跑；上线的版本只删机器，剩下的交给 GitHub 和人。](../../Diagrams/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue.lost-job.svg)

## 做法

账单预计每月约 $177，最大一项是分成三份跑的 SQLite 测试，约 $76。这些数字是子代理从 553 份 job 日志里算出来的，主控抽查了其中四项，没有全查。

我提了三个条件：给 Mac mini 留够余量，别让它卡；磁盘小，每次都要清理干净；只搬最省钱的 job。后来我又补充，如果做法最好，可以多搬一些。主控据此定了预算，在这台 18 核、48 GB 内存的机器上，最多用 9 vCPU 和 18 GB 内存。拿一份 SQLite 测试试跑以后，定成三个槽位，每个 3 vCPU、6 GiB 内存、24 GiB 磁盘。磁盘剩余低于 60 GB，服务就不再提供槽位。

1. Mac mini 上有个后台服务维持三个槽位。每个槽位从停着的模板机克隆一台，工具和依赖都装好了，再启动 runner，也就是从 GitHub 领 job 的程序，它只接一个 job。
2. job 跑完就删掉克隆机，成功、失败、取消、超时都一样。
3. 服务把空闲槽位数公布出去，工作流每次运行读一次，把槽位先分给最省钱的 job，剩下的都去 Ubicloud。
4. 只有人在本仓库里开的 PR 能用槽位，fork 来的不行，而且只限第一次尝试。重跑都留在 Ubicloud。推到主分支的提交也留在那边，因为卡在克隆机上的 job 会拖住等这次运行的部署。

PostgreSQL 测试留在了 Ubicloud。它的数据库放在内存里，试跑时把 6 GiB 占满了，还有 6 个测试失败。

## 结果

| Job | 克隆机上 | Ubicloud 中位数（premium 机型） |
| --- | --- | --- |
| SQLite 测试，三份里的每一份 | 301 到 352 s | 326 到 338 s |
| Web 和服务端 | 214 到 271 s | 448 s |
| 全栈冒烟测试 | 285 到 286 s | 466 s |
| 部署脚本 | 110 到 135 s | 204 s |

克隆机 3.3 到 4.9 s 就能上线。拿最近 150 次运行模拟，每月约省 $69。高峰时三个槽位全满，83% 的运行至少有一个 job 要去 Ubicloud。

两种故障在线上试过，跑的是第 5 轮的代码，不是最后合入的版本。三个槽位都忙的时候重启服务，新实例 2 s 内就接管了，三个 job 都通过。job 跑到一半停掉克隆机，GitHub 在 9 分 41 秒后判 job 失败，重跑在 Ubicloud 上通过。

另外，Ubicloud 更贵的 premium 机型也关掉了。两次完整运行在 standard 机型上跟之前差不多快，价格低 37.5%。

## 选型

| | A：常驻 runner 加清理步骤 | B：每个 job 一台克隆机（选定） | C：换另一家托管商 |
| --- | --- | --- | --- |
| 好处 | 大约半天就能做完 | 每个 job 都从干净环境开始，跟 Ubicloud 一样 | 每月省 $4 到 $6 |
| 代价 | Docker 和包缓存照样共用，清理漏掉的东西越堆越多 | 没有还在维护的工具能用 OrbStack 做这件事，服务得自己写；商用要 OrbStack Pro 许可 | 多一个能读代码的 GitHub App |

选 B 是因为 A 里共用的那些东西正是之前出事的地方。四个旧 runner 共用一个临时目录和一个 Docker，12/01 临时目录写满了，在那之前还攒下 160 个没清掉的 Docker volume。GitHub 文档也推荐自动扩缩用一次性的 runner，不推荐常驻的。C 几乎省不了钱，唯一值得挪走的是 Claude 审查工作流，它改用 GitHub 自家的 runner，走套餐自带的分钟数。

B 也有短处。OrbStack 的机器共用内核，官方文档的原话是 "aren't a full security boundary"，算不上完整的安全边界。

## 删掉的补救

第一轮留了个已知缺陷。服务在 job 中途崩溃的时候，克隆机清掉了，可 14 分钟后 GitHub 还显示 job 在跑。第一份外部审查也报了同一件事。主控判断，必需检查卡住会挡住所有人合并，就让写代码的代理给服务加上：取消这种运行，再到 Ubicloud 上重跑。

到第 4 轮，它已经长成一条链：取消，60 s 后强制取消，重跑，在磁盘上记账，跳过已有新运行取代的运行。代码是多线程的，里面每个决定读的都是滞后几秒到几分钟的 GitHub 状态。审查接连查出下面这样的情况：

- job 正常跑完了，状态还有几秒显示忙碌，结果遭到「补救」，健康的运行就这么取消了。
- 扫描失败会把 job 标成已处理，真丢的 job 就再也不会重跑。
- 推到主分支时，补救取消了整次运行，部署读到的是检查失败。

我问还要多久，又问为什么这么久，然后说一出问题就去查好项目怎么做。三路调研同时发了出去。

| 谁 | runner 消失时怎么办 |
| --- | --- |
| actions-runner-controller、GARM、Actuated 等项目 | 补一台机器，job 的结果交给 GitHub |
| RunsOn 和 Spotter | 会重跑，但只在确认是 Spot 实例回收、且该次尝试已结束并失败之后 |
| GitHub 自己 | 约十分钟后判 job 失败（观察所得，非公开保证） |

「每个 job 一台克隆机」的设计一开始做过这种调研，第 2 轮加的补救却一点没查。

服务随后重写成一个循环，所有决定都由它做，每秒一遍，慢的调用放在线程里跑，只负责把结果报回来。它不再往任何工作流运行里写东西，源码里只要出现这类接口，测试就让构建失败。要回收空闲槽位，就请 GitHub 注销 runner：GitHub 说 runner 没了，就删机器；GitHub 因为 runner 正在跑 job 而拒绝，就留着机器。正在删除的机器，在确认消失之前一直占着槽位，所以删除失败也不会让第四台起来。

丢失和排队中的 job 都不自动恢复，由人重跑。

## 审查和实跑

重写后的服务交给两家不同厂商的审查者。Codex 给出 18 个阻塞项和 10 条建议，Gemini 给出 4 个和 6 条，而当时 65 个测试全过，所以问题都在测试没覆盖的执行顺序里。修掉的意见里有四条是同一个缺陷，都是拿早于事件的观察结果做决定。这项检查现在收进了一个函数，所有这类决定都经过它。

为了当晚合入，意见统一分流了一次：

| 类别 | 条数 | 去处 |
| --- | --- | --- |
| 日常运行就会碰到 | 12 | 合入前修掉 |
| 加固 | 10 | 后续 PR，当天也合入了 |
| 接受 | 9 | 写明风险 |

能不能接受，按最坏情况定：最多让人重跑一个 job，或者让最多三台克隆机和两个模板在磁盘上留到下次启动。

下一轮审查改成封闭清单，每个条件只答「成立」「不成立」或「回归」。Codex 还是查出六点，其中一点一直没暴露，因为测试的准备代码正好关掉了要测的那项检查。再改一轮以后，Gemini 说全部成立，Codex 留下一处很小的时序空档，这条接受了，因为设计本来就容得下它。

还有三个 bug 是跑起来才发现的：

- 停止请求发出 60 s 后，macOS 就杀掉了服务，可配置里写的是 300。这是在这台机器上观察到的，没找到 Apple 的相关文档。现在停止会在 40 s 内结束，克隆机留给下次启动处理。
- 启动命令一返回，runner 就死了，因为 OrbStack 会结束那个会话里的所有东西。现在让它脱离会话运行。
- 克隆超过约 50 s，整台主机就显得不健康。最后一次推送前的检查发现了它，合入前补了测试修掉。

还有一处小毛病没动。克隆机里的工具看到的是 14 个 CPU，配额其实只有 3 个，所以并行会开多。SQLite 测试反正约 300 s 能跑完，就没改。

## 经验

要做恢复机制、而它会往别人的系统里写东西，先查成熟项目怎么做。这次查到，actions-runner-controller 这类项目都把 job 结果留给 GitHub，会重跑的那两家也要等到确认是 Spot 实例回收、且该次尝试已结束并失败。没查就加的补救耗掉了约四小时。现在这成了常设规则：一出问题就去查，跟手头的工作并行。

审查一轮轮查出新 bug，就把意见分流一次，分成现在修、以后修和接受，下一轮改成封闭清单。这次就是这么做，才赶在当晚合入。

测试的准备代码关掉了后台路径，也就把那条路径里的 bug 藏起来了。最后那六点里，有一点就是这么藏住的。

能直接问知道答案的系统，就别从滞后的列表里推断。请 GitHub 注销一次 runner，就知道它是「空闲且已删」还是「忙碌」。

从公布的数字里撤下的槽位，还要再服务一段时间，因为工作流可能已经读过旧数字了。这里是 150 s：数字的有效期 75 s，时钟偏差 30 s，job 进队列 45 s。

## 参考

- 主要改动：PR ▒▒▒▒▒▒▒▒，以 `▒▒▒▒▒▒▒▒▒▒▒▒` 合入；后续：PR ▒▒▒▒▒▒▒▒，以 `▒▒▒▒▒▒▒▒▒▒▒▒` 合入
- 服务本体：`deploy/ci-mini/ci_mini.py`，由 `install.sh` 安装；新鲜度检查是 `machines_since`
- 空闲槽位数：仓库变量 `CI_MINI_SLOTS`，由 `ci.yml` 里的 `Pick runners` 步骤读取
- 重跑丢失的 job：`gh run rerun <run-id> --failed`
- 停止服务：`launchctl bootout`；没有生效的那项设置是 `ExitTimeOut`
- 让 runner 脱离会话：`setsid -f`
- 克隆机里的 CPU 数：`nproc`

## 相关

- [[zh/Cases/Design/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm|在隔离的 OrbStack VM 里跑 Mac mini CI runner]]（这次替换掉的第一套自建方案）
- [[zh/Cases/Design/2026-10-26-self-hosted-ci-on-shared-mac-mini|把停摆的 GitHub Actions 流水线搬到共享 Mac mini]]（共享的 Mac mini 及其 runner 预算）
- [[zh/Cases/Design/2026-10-24-plaid-item-removal-retry-after-verification|Plaid Item 删除与验证后重试]]（另一个每轮审查都在上一轮修复里找到缺陷的设计）
- [[zh/Cases/Design/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits|四个并行 Codex 提速内部招聘站点与规则审查]]（并行 worker 与独立审查）
- [[zh/Cases/Design/2026-06-19-teardown-by-prefix-instead-of-exact-name|Teardown 按前缀清理资源]]（清理一侧：卸载时按名字前缀删除并检查剩余）
- [[zh/Agents/look-up-prior-art-before-designing-job-recovery|设计任务恢复机制前先查成熟做法]] · [[zh/Agents/test-fixture-must-not-suppress-the-path-under-test|测试夹具不能关掉被测路径]] · [[zh/Techniques/triage-review-findings-then-recheck-a-closed-list|审查意见先分流，再按封闭清单复查]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]
- [[zh/Glossary/CI-CD|CI/CD]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/JIT|JIT]] · [[zh/Glossary/e2e|e2e]]
