---
type: case-design
date: 2026-12-03
tags: [design, infra, ci, github-actions, self-hosted-runner, orbstack, launchd, multi-agent, review]
aliases: [CI 省钱, 自建 CI 机器, 每个任务一台新虚拟机, 别自己造补救机制, 审查老是查出新竞态]
status: solved
publish: true
---
# 一次一个 job 的 OrbStack 克隆 CI，与删掉的自动补救

2026-12-03，私有仓库 `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` 最花钱的几个 CI job 从 Ubicloud 搬回了我自己的 Mac mini，每个 job 跑在用完即删的 OrbStack 克隆机里。需求本身很快就做完了，大半时间反而花在主控自己加的补救机制上。那套东西在克隆机中途死掉时自己取消并重跑整个 workflow run，最后整个删掉了。现在克隆机中途死掉，服务只删机器，由 GitHub 判 job 失败，再由人在 Ubicloud 上重跑。这套补救前后耗掉约四小时的修复和审查。

服务由 LaunchAgent（macOS 按用户登录启动的后台服务）托管，维持三个槽位。每个槽位注册一个一次性的 [[zh/Glossary/JIT|JIT]] runner，从停着的 OrbStack 模板克隆出机器，跑一个 job 就整台删掉。服务把空闲槽位数写进仓库变量，`ci.yml` 里的 `Pick runners` 步骤只把同仓库、人开的 [[zh/Glossary/PR|PR]] 的第一次尝试派到空闲槽位。所有重跑和推到 `main` 的提交仍走 Ubicloud。[[zh/Glossary/PR|PR]] ▒▒▒▒▒▒▒▒ 以 `▒▒▒▒▒▒▒▒▒▒▒▒` 合入，后续 ▒▒▒▒▒▒▒▒ 以 `▒▒▒▒▒▒▒▒▒▒▒▒` 合入。

补救里的竞态连着三轮审查都有新的冒出来。直到我问为什么这么久，主控才去查 actions-runner-controller 这类项目怎么处理丢失的 runner，结果没有一家往 workflow run 里写东西。补救随之删掉，服务重写成单写者循环。

![第 2 到 4 轮由服务根据滞后的列表推断 job 丢失，自己取消再重跑；上线版本只删机器，由 GitHub 判 job 失败，人点重跑后落到 Ubicloud。](../../Diagrams/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue.lost-job.svg)

## 背景与约束

从 2026-12-01 起，所有 CI job 都跑在 Ubicloud 上，这是第三方的 GitHub Actions 托管 runner 服务商。四台旧的 Mac mini runner 在线但闲着，因为把 job 派给它们的两个仓库变量在 12/01 清空了（API 看不出是谁清的、为什么清）。子代理审了 553 份 job 日志，算出 Ubicloud 账单的下列数字，主控抽查了其中四项，没有全查：

| 项目 | 数值 |
| --- | --- |
| 12/01 改动后单次 CI 运行 | 按当时在用的 premium 价约 $0.123 |
| 最大开销 | 三个 SQLite 测试分片，每月约 $76 |
| 预计每月 CI 账单 | 约 $177，另有部署和审查 workflow 约 $11 |
| 每日花费 | 11/12 前约 $0.2；仅 12/02 一天 $10.45（standard 价；premium 为 1.6 倍） |
| 553 份抽样日志里的机型 | 全是 `VM Family: premium` |

更早的自建方案见 [[zh/Cases/Design/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm|在隔离的 OrbStack VM 里跑 Mac mini CI runner]] 和 [[zh/Cases/Design/2026-10-26-self-hosted-ci-on-shared-mac-mini|把停摆的 GitHub Actions 流水线搬到共享 Mac mini]]。到 12 月，它是同一台 OrbStack 机器 `ci-runner` 里的四个常驻 runner `mac-mini-r1` 到 `r4`，共用一个 `/tmp`（26 GB 的 tmpfs，`PrivateTmp=no`）、一个 Docker daemon、一个 pnpm store 和一个 pip 缓存。12/01 `/tmp` 写满，此前已经攒下 160 个没清掉的 Docker volume。

我提的条件是下面这几条（意译）。

1. 给 Mac mini 留够余量，别让它卡。
2. 每次都要清理干净，磁盘小。
3. 只搬最省钱的 job。后来补充：如果做法最好，可以多搬一些。

主控把这些条件写成预算交给 worker，worker 是 claude2，也就是第二个跑 Opus 的 Claude Code 账号。

| 限制 | 数值 |
| --- | --- |
| CPU 与内存 | 所有 CI 机器合计不超过 9 vCPU、18 GB，靠 OrbStack 的单机限额落实；不动 OrbStack 全局设置，也不动另一个项目的 `kairo-ci` 机器 |
| 磁盘下限 | 主机剩余空间低于 60 GB 时，通告零槽位并停止克隆 |
| 保留的模板 | 当前一个加上一个 |
| 清理 | job 成功、失败、取消、超时或服务重启后，都删掉克隆机 |
| 凭据 | 运行时借 owner 现有的 `gh` 登录注册 runner；文件、克隆机和日志里都不放 token |

Mac mini 配置为 18 核、48 GB 内存、460 GB 磁盘，开工时约 228 GB 空闲。

## 候选方案

### 方案 A：常驻 runner 加清理 hook

这个方案保留 `r1` 到 `r4`，在 runner hook 里清理 `_work`、job 的临时目录及其容器和 volume，再给每个服务加 `PrivateTmp`，大约半天就能做完。可它只能清理，做不到隔离，Docker daemon 和包缓存照样共用，hook 漏掉的东西还是越堆越多。GitHub 自己的清理示例挂在 job 开始的 hook 上，还提醒别在 job 结束的 hook 里做任何会打断 runner 的事。

### 方案 B：每个 job 一台克隆机

做法是保留一台停着的模板机，装好工具、预热好依赖，每个槽位用 `orbctl clone` 克隆它，启动只接一个 job 的 runner，跑完就删掉克隆机。好处是跟 Ubicloud 一样，每个 job 都拿到全新的 `/tmp`、Docker daemon 和工作目录。GitHub 文档推荐的也是这种，原话是 "GitHub recommends implementing autoscaling with ephemeral self-hosted runners; autoscaling with persistent self-hosted runners is not recommended."，意思是自动扩缩该用一次性的自建 runner，不推荐常驻的。在 Mac mini 上给每个 job 开一台克隆机是常见做法（Tartelet、Cilicon、ephemerd），只是它们用的是 Tart 或 Apple 的 Virtualization 框架。

代价是用 OrbStack 干这件事找不到现成的、还在维护的工具，服务得自己写。`orbctl clone` 会暂停克隆源，所以模板必须单独是一台停着的机器。OrbStack 的机器共用内核，官方文档说它们 "aren't a full security boundary"，算不上完整的安全边界。商用还需要 OrbStack Pro 许可。

### 方案 C：换另一家托管服务商

主控比较了 2 vCPU Linux runner 的每分钟价格。Ubicloud standard（$0.00125）本来就是最便宜的一档，Blacksmith 和 WarpBuild 是 $0.004，GitHub 自家 runner 是 $0.006。再接第三家每月只省 $4 到 $6，代价是多一个能读代码的 GitHub App。唯一值得搬的是 Claude 审查 workflow，每月约 1,958 分钟，它改用 GitHub 托管的 `ubuntu-latest` 和套餐自带的分钟数（12 月至今：原价 $0.84，实付 $0）。

## 决定

最后选了方案 B，job 按能省多少钱逐个分配，PostgreSQL 留在 Ubicloud。方案 A 保留了共用的 Docker daemon 和包缓存，`/tmp` 和 volume 的事故正是从这里出的，方案 C 又几乎省不了钱。

分配顺序是 SQLite 1、2、3，`Web + Server`，`Deploy scripts`，`▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`。只改前端的 PR 不跑 API 分片；要是整次运行一起派，偏偏在 `Web + Server` 和冒烟测试仍在 Ubicloud 上花钱的那些运行里，槽位反而闲着。

槽位大小先在一个 SQLite 分片上量过再定：

| 槽位 | 结果 |
| --- | --- |
| 2 vCPU / 4.5 GiB，`-n 4` | 2 个计时测试失败 |
| 2 vCPU / 4.5 GiB，`-n 2` | SQLite 通过；PostgreSQL job 占满 4.5 GiB，用时 709 s，3 个失败 |
| 3 vCPU / 6 GiB | 分片 182 到 184 s 通过；PostgreSQL 仍占满 6 GiB，6 个并发进程测试失败 |

于是预算定为 3 个 3 vCPU / 6 GiB / 24 GiB 的槽位，PostgreSQL 的数据库放在内存里，留在 Ubicloud。

可分配 job 在克隆机上的耗时，对比当时 Ubicloud 的中位数（premium 机型）：

| Job | 克隆机上线 | 克隆机上 | Ubicloud 中位数 |
| --- | --- | --- | --- |
| SQLite 1 / 2 / 3 | 3.3 到 4.9 s | 301 到 352 s | 326 到 338 s |
| `Web + Server` | 3.5 到 3.7 s | 214 到 271 s | 448 s |
| 冒烟测试 | 3.4 到 3.7 s | 285 到 286 s | 466 s |
| `Deploy scripts` | 3.4 到 3.5 s | 110 到 135 s | 204 s |

拿最近 150 次运行模拟，每月约省 $69。高峰时三个槽位全满，83% 的运行至少有一个 job 溢出到 Ubicloud。

另外，12/02 晚上关掉了 Ubicloud 的 premium runner。两次完整运行在 standard 机型上跟之前差不多快（`Web + Server` 312 到 389 s，之前 448 s；PostgreSQL 440 到 537 s，之前 437 s），价格低 37.5%，所以就一直关着。

## 模块划分

| 单元 | 作用 |
| --- | --- |
| `deploy/ci-mini/ci_mini.py` | 服务本体；由 LaunchAgent 用系统自带的 Python 3.9 运行，只用标准库 |
| `provision-template.sh`、`warm-template.sh` | 构建模板：带 `postgres:16-alpine` 的 Docker、Actions runner、tool cache 里的 Python 3.12、Chromium 依赖的系统库，以及 `main` 上 `requirements.lock` 的全部 wheel |
| `install.sh` | 把文件拷到 `~/Library/Application Support/▒▒▒▒▒▒▒▒▒▒▒▒/` 并加载 LaunchAgent；服务从不直接跑 checkout 里的文件；`uninstall` 可重复执行，并检查还剩什么 |
| `CI_MINI_SLOTS` | 仓库变量，值为 `<epoch> <空闲槽位数>` |
| `ci.yml` 里的 `Pick runners` | 每次运行读一次变量，写出 job 到 runner 标签的映射 |

重写后的 `ci_mini.py` 内部：

- `Service.tick` 是唯一的写者，每秒依据当前视图做一遍全部决定。
- `Life` 是每台机器各一个的状态机，从创建一直管到机器和它的注册都确认消失。
- `gh`、`orbctl` 和日志跟读器跑在线程里。线程只把结果放回队列，并打上这一步开始时的单调时钟时间戳。
- `machines_since` 是唯一的新鲜度检查。凡是读机器列表的决定都经过它，过期或失败的列表推翻不了更新的证据。

```python
def machines_since(self, since, strict=True):
    """The machine list if one was taken after since (or at it, unless strict), else None.

    Every decision that reads the machine list goes through here."""
```

空闲槽位只靠问 GitHub 来回收。服务对 runner 注册发 `DELETE`，看返回：

| GitHub 返回 | 含义 | 动作 |
| --- | --- | --- |
| 成功或 404 | 注册已没了，runner 不会再接 job | 删机器 |
| 422 | runner 正在跑 job | 保留克隆机，让它跑完 |
| 其他 | 不确定 | 10 s 后再问 |

正在删除的机器留作墓碑（tombstone，已发出删除、尚未确认消失的记录）：在 OrbStack 列出它已消失之前一直占着槽位，每 10 s 重发一次删除。所以删除失败也绝不会让第四台机器起来。模板构建，以及任何不是已登记、已停止模板的 `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒-*` 机器，同样占着槽位直到消失。忙碌的槽位只由 30 分钟的看门狗结束（派来的 job 里最长的 `timeout-minutes` 是 25，再加 5）。

## 数据流

计数变化时、以及至少每 30 s，服务发布一次 `<epoch> <free>`。槽位要算空闲，runner 必须已在日志里打出 `Listening`，而且最近一次成功的注册轮询晚于这一刻、不超过 60 s、显示 runner 在线且空闲。

`Pick runners` 只在下面这些条件全满足时采用这个值：同仓库发起的 `pull_request` 运行，作者不是 bot，且是第 1 次尝试；格式完全匹配 `^(0|[1-9][0-9]{0,9})\ ([0-3])$`；通告的年龄落在 `[-30 s, 75 s)` 之内。它在路径过滤选中的 job 里按优先级分发空闲槽位。每个派出去的 job 还在自己的 `runs-on` 里再查一次尝试次数，这样即使 GitHub 复用第一次尝试的输出，重跑也会落到 Ubicloud：

```yaml
runs-on: ${{ github.run_attempt == 1 && fromJSON(needs.changes.outputs.runners || '{}').web || 'ubicloud-standard-4' }}
```

推到 `main` 的提交从不使用槽位：卡在克隆机上的 job 会拖住整次运行，而 dev 部署要等这次运行成功。

槽位的生命周期：

```text
provisioning -> starting -> idle -> busy -> deleting
                               \-> draining -> retiring -> deleting   (DELETE: gone or 404)
                                                       \-> busy        (DELETE: 422)
starting: not listening after 180 s -> draining
idle: unhealthy host, registration offline or missing in two polls, machine stopped,
      runner exited -> draining
```

槽位从通告里撤下后，自最后一次把它算进去的通告起，还要继续服务 150 s：75 s 的通告有效期，加上 workflow 里 30 s 的时钟偏差容忍，再加 45 s 让派出的 job 进到 GitHub 队列。三次实测里，从 `Pick runners` 读通告到 job 入队最多用了 9 s。发布失败的通告可能其实已经到了 GitHub，所以它的槽位从发出那一刻起就开始排空。

## 弯路：自动补救

### 怎么加进来的

第 1 轮用了两小时，交付的正是需求：一机一 job，用完即删，不超预算。PR 是绿的，三个槽位已上线。worker 的报告列出了一个已知缺陷：服务在 job 中途崩溃时，克隆机清掉了，可 14 分钟后 GitHub 仍显示 job 在跑，只能手动取消。第一份异厂商审查（Gemini）在 13 条意见里也报了同一件事：克隆机中途死掉会让一个必需检查挂在「进行中」约 14 到 15 分钟。

主控判断，卡住的必需检查会挡住所有人合并，应该自动处理。第 2 轮的 brief 让 worker 由服务取消这种运行，再到 Ubicloud 上重跑。提交 `▒▒▒▒▒▒▒▒▒▒▒▒` 加入了这套逻辑，到第 4 轮已经长成一条链：取消运行、60 s 后强制取消、调 `rerun-failed-jobs`、维护 `rescues.json` 文件、扫描 job、跳过已有更新运行取代的运行。代码是多线程的，里面每个决定读的都是滞后几秒到几分钟的 GitHub 状态。

### 三轮竞态

| UTC，12/03 | 事件 |
| --- | --- |
| 01:18 | 实现交给 claude2 |
| 约 03:16 | 第 1 轮完成：PR 绿，3 个槽位上线 |
| 03:41 | 第一份审查（Gemini Carbon）：13 条意见，包括挂在「进行中」的 job |
| 03:45 | 第 2 轮开工，brief 里带着补救 |
| 05:10 | 第 2 轮的两份审查（经 agy CLI 跑的 Claude Opus、Gemini Carbon）：4 个阻塞项。补救会取消整次运行，推到 `main` 时部署读到「CI 失败」；过期的机器列表会杀掉健康或忙碌的槽位；分支名带 `#` 或 `+` 时查不到更新的运行；服务不健康期间排队的 job 最多等 24 h |
| 06:13 | 第 3 轮复查：3 个阻塞级的顺序缺陷。正常跑完的 job，注册状态还有几秒显示忙碌，就会遭到「补救」，健康的运行随之取消；扫描失败会把 job 标成已处理，真丢的 job 就永远不会重跑；回收与槽位启动撞上时，会留下没人看管的 runner 进程 |
| 06:23 到 06:25 | owner 问还要多久，接着问为什么这么久 |
| 06:26 | owner：一出问题就去查好项目怎么做，几路并行查 |
| 06:30 | Codex（Astra）只读审计第 3 轮：17 个阻塞级交错时序和 4 条建议，多数在补救路径里；主循环可能取消正常在跑的 job，重启后可能取消已经转到 Ubicloud 的重跑 |
| 06:37 | 三份调研报告交回 |
| 06:39 | 决定：删掉补救，把服务重写成单写者循环 |

我问为什么这么久，主控的回答是第 1 轮两小时就把需求做完了，之后的四小时都花在它自己加的补救上，而它低估了这套补救有多复杂。

### 成熟项目的做法

06:27 三路问题同时发了出去，带网页搜索的 Codex 会话查成熟项目怎么处理中途死掉的 runner，agy（Gemini）会话查自建和托管 runner 之间怎么回退，还有个 Claude 子代理查这类守护进程的结构。

| 来源 | 行为 |
| --- | --- |
| actions-runner-controller（ARC）、github-aws-runners、GARM、Actuated、Cirrus/Orchard、myshoes | 补 runner 容量，job 结果交给 GitHub；没有一家取消或重跑 workflow run |
| RunsOn，以及 ARC 的附加组件 Spotter | 只在确认是 Spot 实例回收、且该次尝试已结束并失败后才重跑 |
| GitHub | 派给 runner 却没人领走的 job 60 s 后回到队列；runner 消失的 job 约十分钟后判失败（观察所得，非公开保证）；标签匹配不到任何 runner 的 job 最多等 24 h；没有排队超时，也没有备用 `runs-on`；`timeout-minutes` 不算排队时间；`GITHUB_TOKEN` 调 runners API 返回 403 |
| 控制器设计 | 一个 reconcile 循环当唯一写者，每个资源一个状态机，每次观察都带时间戳，正在删除的资源留墓碑 |

最初的设计为「每个 job 一台克隆机」做过这类调研，第 2 轮加的恢复路径却一点都没查。

### 替代做法

服务现在只在两处写 GitHub Actions：runner 注册和 `CI_MINI_SLOTS` 变量。源码里只要出现任何 run 级接口，测试就让构建失败：

```python
def test_source_never_writes_to_a_workflow_run(self):
    source = (ROOT / "deploy/ci-mini/ci_mini.py").read_text()
    for endpoint in (r"/cancel", r"force-cancel", r"rerun", r"/jobs\b",
                     r"actions/runs", r"actions/workflows", r"rescue"):
        self.assertIsNone(re.search(endpoint, source, re.IGNORECASE), endpoint)
```

克隆机中途死掉时，服务记一行 `lost job ... on runner ...` 并删掉机器，墓碑占住槽位。GitHub 判 job 失败，人点 Re-run failed jobs（`gh run rerun <run-id> --failed`），第 2 次尝试过不了 `runs-on` 的判断，落到 Ubicloud 上跑。运行 `▒▒▒▒▒▒▒▒▒▒▒▒` 的实测：SQLite (2) 的克隆机在 07:27:49Z 停掉，GitHub 在 07:37:35Z 判 job 失败（9 分 41 秒后），07:40:37Z 发起的重跑在 07:40:59Z 于 `ubicloud-standard-4` 上开始，07:46:45Z 通过。

我这次提的要求现在成了常设规则，一出问题就去查成熟项目怎么解决，调研和手头工作并行。见 [[zh/Agents/look-up-prior-art-before-designing-job-recovery|设计任务恢复机制前先查成熟做法]]。

## 跑起来才发现

头一个问题出在 launchd 的停止期限上。三个槽位空闲时，`launchctl bootout` 到 60 s 就 SIGKILL 了进程，可 plist 里 `ExitTimeOut` 设的是 300。这是 2026-12-03 在这台主机上观察到的，没找到 Apple 的相关文档。现在停止时只尝试撤回通告，收到信号后 40 s 内退出，所有克隆机都留给下次启动、`sweep` 或 `uninstall` 处理。要是撤回没送到 GitHub，最后一次通告在发布后最多 105 s 内仍然有效（75 s 加 30 s 偏差容忍）。

第二个是 runner 会随会话一起死。启动命令一返回，OrbStack 就结束那个会话的进程组，后台启动的 runner 跟着没了。现在用 `setsid -f` 让 runner 脱离出来，输出写进克隆机里的 `~/runner.log`，等第一行写出来才返回。服务跟读这个文件，重启后从头重放，所以重启不会打断在跑的 job。

第三个是克隆慢会让主机看起来不健康。第 7 轮推送前检查发现，克隆耗时超过约 50 s 主机就显得不健康，这个 bug 从第 5 轮起就在，合并前补了测试修掉。

线上场景（UTC，12/03）。前四个跑在第 5 轮重写后的代码上，两次重装分别是第 6、7 轮：

| 场景 | 结果 |
| --- | --- |
| 正常 PR 运行 `▒▒▒▒▒▒▒▒▒▒▒▒` | SQLite 1 到 3 在 07:20:23Z 于克隆机上开始，07:25:28 到 33Z 通过，每个约 305 s |
| 三个槽位忙碌时重启服务 | 07:21:46Z 执行 `launchctl kickstart -k`；旧实例立即退出，新实例 2 s 内接管 3 个忙碌槽位（job 名取自重放的日志），三个分片都在 07:25Z 通过 |
| job 中途停掉克隆机 | 即上面那次运行，GitHub 9 分 41 秒后判 job 失败；之后 6 s 墓碑释放槽位 |
| 一闲一忙时触发磁盘下限，运行 `▒▒▒▒▒▒▒▒▒▒▒▒` | 07:38:36Z 写入下限，同一秒发布 `<epoch> 0`；空闲克隆机 07:40:00Z 经 `DELETE` 回收；两个忙碌 job 都通过（07:42:27Z、07:43:08Z） |
| 重装：第 6 轮（08:29:36Z）与第 7 轮（09:07:14Z） | 旧实例 1 s 内撤回通告并退出；新实例接管 3 台空闲克隆机，保留 150 s，经 `DELETE` 回收，再起 3 台新的 |

## 收敛的审查

### 重写后的两份完整审查

重写版本（head `▒▒▒▒▒▒▒▒▒▒▒▒`）交给两家不同厂商的审查者。全新上下文里的 Codex（Astra）给出 18 个阻塞项和 10 条建议；Gemini（Carbon）给出 4 个和 6 条。这个 head 上 65 个测试全过，问题都在测试没覆盖的执行顺序里。两位审查者都提到的：

- 删除前收集诊断信息可能卡住，机器于是永远删不掉；
- 中断的模板构建不算占槽位，可能跑起第四台机器；
- 启动时 OrbStack 还没跑起来，读到的空列表当成了没有机器，空闲 runner 随之注销；
- 模板重建是否结束，依据的是更旧的机器列表，结果撤下了所有空闲槽位；
- 迟到的轮询结果可能把 job 的开始时间往回拨，job 刚开始机器就遭删除。

▒▒▒▒▒▒▒▒ 修掉的意见里有四条是同一个缺陷，都是用早于事件的观察结果做决定：上面的后三条，再加上机器列表还在途时就开始克隆。修法是把这项检查收进一个函数 `machines_since`，所有这类决定都经过它。

### 分流，不再开放审查

为了当晚合入，28 + 10 条意见分成三类：

| 类别 | 条数 | 去处 |
| --- | --- | --- |
| 日常运行就会碰到 | 12 | 在 ▒▒▒▒▒▒▒▒ 修掉 |
| 加固（日志行数上限、线程启动失败、`0600` 日志文件、按槽位记账、`sweep` 自检等） | 10 | 后续 ▒▒▒▒▒▒▒▒ |
| 接受 | 9 | 写进 ▒▒▒▒▒▒▒▒ 的风险一节 |

接受的条目里，有停止后留下的克隆机要等下次启动才清，有 JIT 配置在客机的进程参数里看得到（这是 GitHub 自己的 `run.sh --jitconfig` 接口，一次性，用完机器就删）。另外 job 在自己的克隆机里有 root 权限，机器没了 30 分钟后 GitHub 还报忙碌的注册，服务就放弃处理，接管 job 时忙碌看门狗会重新计时，万一账号丢了权限，404 会当成「已删除」。接受的门槛是按最坏情况定的，剩下的问题最多让人把一个 job 重跑到 Ubicloud，或者让最多三台克隆机和两个模板在磁盘上留到下次启动；一条 `launchctl bootout` 能让新运行在 105 s 内回到 Ubicloud。第 6 轮的线上验证缩减到一次重装和一次正常 PR 运行。

### 限定范围的复查

第 6 轮之后的复查是封闭清单，不是新的开放审查：每个列出的条件只答「成立」「不成立」或「回归」，并附上能说明问题的代码执行顺序。Codex（Astra）仍查出六点：

1. 收到停止信号后，还在途的 runner 列表仍可能触发注销；
2. `orbctl list` 退出码为 0 但 stdout 为空时，读成了「没有机器」；
3. 关于已替换模板的迟到重建检查会再起一次构建；
4. 排空时间从 tick 开始算，而不是从发布算，实际排空可能只有 138 s 而非 150 s；
5. OrbStack 宕着时仍会派发模板构建（回归）；
6. 三句文档，其中一句让运维等一个 `sweep` 永远到不了的状态。

第 3 点一直没暴露，因为模板的测试夹具关掉了定期重建检查，而这正是被测路径。第 2 点的测试直接注入事件，从没走列表解析。见 [[zh/Agents/test-fixture-must-not-suppress-the-path-under-test|测试夹具不能关掉被测路径]]。

第 7 轮（`▒▒▒▒▒▒▒▒▒▒▒▒`）之后，Gemini 返回 `ALL HOLD`。Codex 留下一条残留：SIGTERM 如果落在 `Service.dispatch` 里、介于 `stop_signal` 检查和记录任务那一行之间，仍会放出一次注销或删除。这条接受了：它跟「信号在 dispatch 之后一瞬间到达」分不出区别，而设计本来就容忍后者，停止时不等在途的删除，下次启动会接管或清掉剩下的东西。Codex 还把每条新测试放到上一个提交上跑：7 条里 6 条失败，第 7 条断言的日志行旧代码本来就会打。

方法整理在 [[zh/Techniques/triage-review-findings-then-recheck-a-closed-list|审查意见先分流，再按封闭清单复查]]。

## 最终状态

| 项目 | 数值 |
| --- | --- |
| ▒▒▒▒▒▒▒▒ | 2026-12-03 09:35Z 以 `▒▒▒▒▒▒▒▒▒▒▒▒` 合入 |
| ▒▒▒▒▒▒▒▒ | 2026-12-03 18:21Z 以 `▒▒▒▒▒▒▒▒▒▒▒▒` 合入；11 个提交，每项一个 |
| 测试 | `unittest discover -s deploy/tests -p 'test_ci*.py'`：Python 3.12 和 `/usr/bin/python3` 3.9 上各 103 个（▒▒▒▒▒▒▒▒ 之前 85 个） |
| 主机 | 跑的是合入后的代码（已安装 `ci_mini.py` 的哈希与 `main` 一致）；3 台空闲克隆机和 2 个模板；约 236 GiB 空闲；OrbStack 数据 22.6 GiB |
| 克隆机隔离 | 没有 `/Users` 和 `/mnt/mac`；`mac uname -a` 报 `dial: no such file or directory` |
| 克隆机限额 | `cpu.max` = `300000 100000`，`memory.max` = 6 GiB；写入恰好在 24 GiB 处停止 |
| 磁盘占用 | 模板每个 2.6 GB；空闲克隆机 16 kB 到 8.9 MB；峰值在 SQLite 分片上约 760 MB，冒烟测试上 4.9 GB |
| 三个分片同时跑时的主机负载 | CPU 空闲 28% 到 65%，`memory_pressure` 空闲 81% 到 82% |
| 旧方案 | `ci-runner` 机器（15.6 GB）、注册 `mac-mini-r1..r4`、变量 `CI_RUNNER_HEARTBEAT` 及其 token 均已删除 |

还有一处小毛病：克隆机里 `nproc` 报 14 个 CPU，而配额只有 3 个，按 `nproc` 决定并行度的工具会超额。SQLite 分片在克隆机上约 300 s 跑完，所以没动。

运维命令：

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒.ci-mini.plist   # start
launchctl bootout gui/$(id -u)/com.▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒.ci-mini                                 # stop
/usr/bin/python3 "$HOME/Library/Application Support/▒▒▒▒▒▒▒▒▒▒▒▒/bin/ci_mini.py" sweep    # after a stop: delete clones now
gh run rerun <run-id> --failed                                                            # a job lost on a clone
bash deploy/ci-mini/install.sh uninstall                                                  # remove for good
```

## 范围之外（YAGNI）

- 丢失或排队中的 job 不做自动恢复。丢失的 job 由人重跑，主机关着时排队的 job 先取消再重跑，两种都落到 Ubicloud。
- PostgreSQL 不上克隆机，它的内存数据库在 6 GiB 里放不下。
- 推到 `main` 的提交、重跑、bot 和 fork 发起的 PR 都留在 Ubicloud。仓库是私有的，fork workflow 在仓库和组织两级都已禁用。
- 第三家 CI 服务商不接，每月只省 $4 到 $6。
- `scripts/run-in-private-netns.sh` 我还没删，虽然 CI 已经不调它。删它的触发条件是合入后两周内，克隆机上的冒烟测试没出过 `ERR_NETWORK_CHANGED`。

## 经验与小技巧

下次要做恢复机制，而它会往别人的系统里写东西（这里是 workflow run），我会先查这个领域的成熟项目怎么做，这次它们全都把 job 结果留给 GitHub。见 [[zh/Agents/look-up-prior-art-before-designing-job-recovery|设计任务恢复机制前先查成熟做法]]。

审查一轮轮地查出新 bug 时，应该停下来把意见分流一次，现在修、后续修、写明风险后接受，下一轮审查改成封闭清单。见 [[zh/Techniques/triage-review-findings-then-recheck-a-closed-list|审查意见先分流，再按封闭清单复查]]。

测试夹具关掉了后台路径，也就把那条路径里的 bug 一起藏起来了。见 [[zh/Agents/test-fixture-must-not-suppress-the-path-under-test|测试夹具不能关掉被测路径]]。

能直接问权威来源就别从滞后的列表里推断，对 runner 注册发一次 `DELETE`，就能知道它是「空闲且已删」还是「忙碌」。

正在删除的资源在确认消失之前要一直占着槽位，删除失败了也不能给新资源腾位置。

已经读过通告的 workflow，在槽位撤下之后仍可能把 job 派过来，所以撤下的槽位要把整个窗口服务完，也就是通告有效期、时钟偏差和排队时间。

在 launchd 下，不管 `ExitTimeOut` 写多少，这台主机上的停止路径都要按 60 s 设计（[[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]）。

## 相关

- [[zh/Cases/Design/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm|在隔离的 OrbStack VM 里跑 Mac mini CI runner]]（这次替换掉的第一套自建方案）
- [[zh/Cases/Design/2026-10-26-self-hosted-ci-on-shared-mac-mini|把停摆的 GitHub Actions 流水线搬到共享 Mac mini]]（共享的 Mac mini 及其 runner 预算）
- [[zh/Cases/Design/2026-10-24-plaid-item-removal-retry-after-verification|Plaid Item 删除与验证后重试]]（另一个每轮审查都在上一轮修复里找到缺陷的设计）
- [[zh/Cases/Design/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits|四个并行 Codex 提速内部招聘站点与规则审查]]（并行 worker 与独立审查）
- [[zh/Cases/Design/2026-06-19-teardown-by-prefix-instead-of-exact-name|Teardown 按前缀清理资源]]（清理一侧：`uninstall` 按 `▒▒▒▒▒▒▒▒-` 前缀删除并检查剩余）
- [[zh/Agents/look-up-prior-art-before-designing-job-recovery|设计任务恢复机制前先查成熟做法]] · [[zh/Agents/test-fixture-must-not-suppress-the-path-under-test|测试夹具不能关掉被测路径]] · [[zh/Techniques/triage-review-findings-then-recheck-a-closed-list|审查意见先分流，再按封闭清单复查]]
- [[zh/Glossary/CI-CD|CI/CD]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/JIT|JIT]] · [[zh/Glossary/e2e|e2e]]
