---
type: case-design
date: 2026-10-13
tags: [design, infra, ci, github-actions, orbstack, docker, macos]
aliases: [Mac mini 跑 CI, 自建 runner, Mac 离线切回云端, CI 虚拟机隔离, Ubicloud 迁本地]
status: solved
publish: true
---
# 在隔离的 OrbStack VM 里跑 Mac mini CI runner

我把某个应用仓库里四个重的 [[zh/Glossary/CI-CD|CI]] 任务从 Ubicloud（专门托管构建机器的公司）搬到了一台 Mac mini 上。GitHub 允许把它的 runner 程序装在自己的机器上，任务指定了这台机器的标签，就会到这里来跑。麻烦的是 CI 跑的是别人的代码，而且这些任务要起的数据库容器只能在 Linux 上用。

所以 runner 都放在 Mac 上的 Linux 虚拟机里，跟 Mac 的文件和网络隔开。虚拟机每分钟发一次心跳，表示自己还活着，心跳一停，新的 CI 就自己回到 Ubicloud，不用人去切。2026-10-13 第一次跑，四个任务有三个一次通过，剩下那个是因为缺测试浏览器要用的系统库，现在安装脚本会把它们装上。

## 搭建

1. 虚拟机跑在 OrbStack 里，它是 macOS 上跑轻量 Linux 虚拟机和 Docker 的应用。虚拟机最多用 Mac 18 核里的 12 核、48 GB 内存里的 24 GB，闲着的内存会还给 macOS。
2. 里面有六个 runner，各自是独立的服务。两个 PR 一共 8 个任务，分 6 个位置，差不多能同时跑，第三个 PR 要等空位。
3. 每个 runner 最多用 4 核，免得某个任务的测试进程把别人的 CPU 抢光。有一次 CI 里量过，网页端和服务端的单元测试峰值到过 7 核。
4. 四个脚本都在 Mac 上执行，分别负责安装、开启心跳、检查状态和整个拆掉。已经有的东西会跳过，所以重跑没关系。

有两类任务没搬。部署构建要 x86 的机器，而这台 Mac 是 arm64。轻的任务在 GitHub 自己的机器上几秒就跑完了。

## 结果

| 任务 | 第一次运行 |
| --- | --- |
| 网页端和服务端测试 | 通过，66 s |
| 带数据库的 API 测试 | 通过，109 s |
| 部署脚本测试 | 通过，92 s |
| 全链路浏览器测试 | 失败，缺浏览器的系统库 |

浏览器的安装命令只下载浏览器本身，它在 Ubuntu 上还要的 15 个系统包得另外装。

磁盘占用比估计的大不少。README 里写虚拟机装完是 2 到 3 GB，实际是 14.2 GB。每个 CI 任务还会留下没有名字的数据库存储卷，探测的时候已经攒了 8 个，一共 640.6 MB。现在每 3 天清理一次，正在干活的 runner 不碰，这些存储卷和共用的缓存要等一个任务都没有的时候才清。

## 选型

| 要定的事 | 选了 | 没选 | 原因 |
| --- | --- | --- | --- |
| 任务去哪跑 | 每分钟发一次心跳，最近一次不到 5 分钟才派给 Mac | 手动改仓库里的设置 | Mac 停机前得有人记得切回去，已经排上队的任务还会一直等 |
| 依赖缓存 | 六个 runner 共用包管理工具自己的缓存 | 每个任务各自解压缓存包 | 往共用目录里解压的时候，别的任务正在读，文件会坏 |
| 心跳用的令牌 | 只能改一个仓库的变量 | 带 `repo` 权限的旧式令牌 | 旧式的只留作后备，组织不许用小权限令牌才用它 |

选中的做法也有代价。发心跳要用能改仓库变量的令牌，而这个令牌只能放在虚拟机里。派任务的判断最多会比 Mac 的真实状态晚 5 分钟。共用的缓存万一坏了，得手动清。

## 隔离

隔离之前，先在虚拟机里探了一遍，看任务原本能看到什么。Mac 的主目录能列也能读，Mac 的系统目录挂了进来，还能写。别的虚拟机的存储也看得到，里面有数据库，还有某个机器人的密钥。

然后打开 OrbStack 的两个设置，Mac 的文件、辅助命令和主机网络就都拿掉了，只留下外网，因为 runner 要连 GitHub。

![runner、心跳脚本和数据库容器都在隔离的虚拟机里，能连 GitHub，碰不到 Mac 的文件和网络。](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.topology.svg)

文档里写的隔离后检查是这几条：

```bash
orb config get machine.ci-runner.isolated      # true
orb -m ci-runner -u runner ls /mnt/mac         # must be empty or missing
mount | grep -ci virtiofs                      # inside the VM: must print 0
```

它只数 Mac 目录用的那种挂载。别的虚拟机的存储是用另外的方式挂进来的，这个检查看不到，隔离以后还在不在，没有记录。隔离以后也没有留下重新探测的记录。

在虚拟机里面，任务可以拿到 root，所以边界在虚拟机的外沿，不在用户账号上。心跳用的令牌，任务也就读得到，好在它只能改一个仓库的变量，影响有限。

## 自动回退

虚拟机每分钟把当前时间写进仓库的变量，每次 CI 开始的时候拿它跟现在的时间比。没有 runner 在跑它就不写，所以只要停掉 runner，新的任务就会去别处。

![最近一次心跳不到 5 分钟、标签也设好了，重任务才派给 Mac，否则去 Ubicloud。](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.routing.svg)

Mac 或者虚拟机停了，runner 停了，心跳都会断。看脚本还能推出第三种情况，令牌大约一年后过期，又没有东西给它续，过期以后也会同样回退。

已经在路上的任务，回退救不了。排队等 Mac 的任务会一直排着，要人去取消或者重跑。正在跑的任务，在 runner 失联大约 10 分钟以后失败，重跑就会去 Ubicloud。

![装好以后 runner 就能接任务，设好标签后重任务派过来，虚拟机停掉后新的任务回到 Ubicloud。](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.lifecycle.svg)

拆的时候，脚本先让 CI 回到 Ubicloud，再去掉 runner。它还会按名字前缀把这台机器剩下的 runner 都删掉，虚拟机已经不在的那些也能清到。

## 经验

往不稳的机器上派活，用的那个设置要一直刷新才有效。不管是断电、虚拟机挂了、runner 停了还是令牌过期，心跳都会断，CI 就自己回退了。

隔离不受信任的代码之前先探一遍它能看到什么，隔离以后把探到的每一种都查一遍。这次的检查只查了引出它的那一种。

几个 runner 共用主目录，工具用原子操作写的缓存可以共用，靠解压恢复的缓存不行。

OrbStack 有些设置要重启它自己才生效，所以安装脚本会先读当前的值，变了才重启。更一般的说法见 [[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]。

定时脚本的输出要是都丢掉了，就得自己把失败写进文件。这里心跳发失败了，只有那份日志会留下记录。见 [[zh/Agents/cron-script-silent-death-under-set-e|cron-script-silent-death-under-set-e]]。

## 参考

- 脚本：`setup.sh`、`heartbeat.sh`、`status.sh`、`teardown.sh`
- 仓库变量：`CI_RUNNER_SMALL` 和 `CI_RUNNER_LARGE` 存标签，`CI_RUNNER_HEARTBEAT` 存最近一次心跳的时间
- 手动切回 Ubicloud：对两个标签变量用 `gh variable delete`
- 隔离设置：`isolated` 和 `isolate_network`
- 每个 runner 的 CPU 上限：systemd drop-in 里的 `CPUQuota=400%`
- 数据库容器：`services: postgres`，runner 只在 Linux 上支持
- 不带系统库的浏览器安装命令：`playwright-core install chromium`
- 心跳失败的日志：`/var/log/ci-heartbeat.log`

## 相关

- [[zh/Cases/Design/2026-06-19-teardown-by-prefix-instead-of-exact-name|2026-06-19-teardown-by-prefix-instead-of-exact-name]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Agents/cron-script-silent-death-under-set-e|cron-script-silent-death-under-set-e]]
- [[zh/Cases/Debug/2026-07-07-cron-job-appears-untriggered-script-died-silently|2026-07-07-cron-job-appears-untriggered-script-died-silently]]
- [[zh/Cases/Design/2026-11-04-structure-assistant-submit-recovery-and-abandon|2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[zh/Cases/Design/2026-10-26-self-hosted-ci-on-shared-mac-mini|2026-10-26-self-hosted-ci-on-shared-mac-mini]]
- [[zh/Cases/Design/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue|2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]（取代这套方案的做法：一次一个 job 的克隆机，替换常驻 runner）
- [[zh/Glossary/CI-CD|CI-CD]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/Playwright|Playwright]] · [[zh/Glossary/pipefail|pipefail]]
