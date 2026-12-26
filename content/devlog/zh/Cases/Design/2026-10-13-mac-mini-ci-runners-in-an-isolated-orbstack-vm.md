---
type: case-design
date: 2026-10-13
tags: [design, infra, ci, github-actions, orbstack, docker, macos]
aliases: [Mac mini 跑 CI, 自建 runner, Mac 离线切回云端, CI 虚拟机隔离, Ubicloud 迁本地]
status: solved
publish: true
---
# 在隔离的 OrbStack VM 里跑 Mac mini CI runner

我把某个应用仓库里四个比较重的 [[zh/Glossary/CI-CD|CI]] 任务，从 Ubicloud（专门托管构建机器的公司）搬到了一台 Mac mini 上。GitHub 的 runner 程序可以装在自己的机器上，任务只要指定了这台机器的标签，就会派到这里来跑。麻烦的是，CI 跑的是别人写的代码，而且这些任务要启动数据库容器，这种容器只能在 Linux 上用。

所以 runner 都装在 Mac 上的 Linux 虚拟机里，跟 Mac 的文件和网络隔开。虚拟机每分钟发一次心跳，表示自己还在运行。心跳一停，新的 CI 任务就会自动回到 Ubicloud 上跑，不用人去切换。2026-10-13 第一次跑，四个任务里有三个一次就通过了，剩下那个没通过，是因为缺了测试浏览器要用的系统库，现在安装脚本会把这些库也装上。

## 搭建

1. 虚拟机跑在 OrbStack 里，这个 macOS 应用可以跑轻量的 Linux 虚拟机和 Docker。Mac 有 18 核、48 GB 内存，虚拟机最多能用其中的 12 核和 24 GB，闲着的内存会还给 macOS。
2. 虚拟机里有六个 runner，每个都是独立的服务。两个 PR 一共是 8 个任务，分给这 6 个 runner，差不多能同时跑，第三个 PR 的任务就得等有 runner 空出来。
3. 每个 runner 最多用 4 核，免得某个任务的测试进程把 CPU 占满，别的任务跑不动。有一次在 CI 里量过，网页端和服务端的单元测试最多用到了 7 核。
4. 有四个脚本，都在 Mac 上执行，分别负责安装、开启心跳、检查状态和全部拆掉。已经有的东西，脚本会跳过，所以重复跑也没关系。

有两类任务没有搬过来。一类是部署用的构建，它要 x86 的机器，而这台 Mac 是 arm64。另一类是比较轻的任务，在 GitHub 自己的机器上几秒就跑完了。

## 结果

| 任务 | 第一次运行 |
| --- | --- |
| 网页端和服务端测试 | 通过，66 s |
| 带数据库的 API 测试 | 通过，109 s |
| 部署脚本测试 | 通过，92 s |
| 全链路浏览器测试 | 失败，缺浏览器的系统库 |

安装浏览器的命令只会下载浏览器本身，它在 Ubuntu 上还需要 15 个系统包，得另外装。

磁盘占用比估计的大不少，README 里写虚拟机装完是 2 到 3 GB，实际是 14.2 GB。另外，每个 CI 任务都会留下没有名字的数据库存储卷，检查的时候已经攒了 8 个，一共 640.6 MB。现在每 3 天会清理一次，清理的时候不会动正在跑任务的 runner，而这些存储卷和共用的缓存，要等一个任务都没有的时候才会清。

## 选型

| 要定的事 | 选了 | 没选 | 原因 |
| --- | --- | --- | --- |
| 任务去哪跑 | 每分钟发一次心跳，最近一次不到 5 分钟才派给 Mac | 手动改仓库里的设置 | Mac 停机前得有人记得切回去，已经排上队的任务还会一直等 |
| 依赖缓存 | 六个 runner 共用包管理工具自己的缓存 | 每个任务各自解压缓存包 | 往共用目录里解压的时候，别的任务正在读，文件会坏 |
| 心跳用的令牌 | 只能改一个仓库的变量 | 带 `repo` 权限的旧式令牌 | 旧式的只留作后备，组织不许用小权限令牌才用它 |

这样选也有不好的地方。发心跳要用能改仓库变量的令牌，而这个令牌只能放在虚拟机里。Mac 的状态变了，任务该派到哪里，最多要过 5 分钟才会跟着变。共用的缓存万一坏了，得手动去清。

## 隔离

做隔离之前，先在虚拟机里查了一遍，看 CI 任务在里面能看到哪些东西。结果 Mac 的主目录能列出来，也能读，Mac 的系统目录也挂载在里面，而且可以写。别的虚拟机的存储也看得到，里面有数据库，还有某个机器人的密钥。

然后打开了 OrbStack 的两个设置，这样虚拟机里就用不了 Mac 的文件、辅助命令和主机网络了，只留下外网，因为 runner 要连 GitHub。

![runner、心跳脚本和数据库容器都在隔离的虚拟机里，能连 GitHub，碰不到 Mac 的文件和网络。](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.topology.svg)

文档里写的检查办法，是在隔离以后跑这几条命令：

```bash
orb config get machine.ci-runner.isolated      # true
orb -m ci-runner -u runner ls /mnt/mac         # must be empty or missing
mount | grep -ci virtiofs                      # inside the VM: must print 0
```

这个检查只会数 Mac 目录用的那种挂载。别的虚拟机的存储是用另一种方式挂进来的，它查不到，隔离以后还能不能看到那些存储，也没有记录。另外，隔离以后有没有重新查过一遍，同样没有记录。

任务在虚拟机里可以拿到 root，所以靠用户账号是限制不住它的，真正把它隔开的是虚拟机这一层。这样一来，发心跳用的令牌任务也能读到，不过这个令牌只能改一个仓库的变量，影响有限。

## 自动回退

虚拟机每分钟会把当前时间写进仓库的变量，每次 CI 开始的时候，就拿这个时间跟现在比。要是没有 runner 在运行，虚拟机就不写，所以只要停掉 runner，新的任务就会派到别处去。

![最近一次心跳不到 5 分钟、标签也设好了，重任务才派给 Mac，否则去 Ubicloud。](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.routing.svg)

Mac 或者虚拟机停了，心跳会断，runner 停了，心跳也会断。从脚本里还能推出第三种情况，就是令牌大约一年后会过期，又没有程序去续，过期以后 CI 也会同样回到 Ubicloud。

不过，已经派给 Mac 的任务不会跟着转走。还在排队的会一直排下去，要有人去取消或者重跑。正在跑的，会在 runner 失去联系大约 10 分钟以后失败，再重跑就会去 Ubicloud。

![装好以后 runner 就能接任务，设好标签后重任务派过来，虚拟机停掉后新的任务回到 Ubicloud。](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.lifecycle.svg)

要把整套东西拆掉的时候，脚本会先让 CI 回到 Ubicloud，再删掉 runner。它还会按名字前缀，把这台机器剩下的 runner 都找出来删掉，就算它们的虚拟机已经不在了，也能删到。

## 经验

要把任务派给随时可能停掉的机器，控制派任务的那个设置就要做成一直更新才有效的那种。不管是断电、虚拟机挂了、runner 停了，还是令牌过期，心跳都会断，CI 就会自动回到 Ubicloud。

要隔离不受信任的代码，就先查一遍它能看到哪些东西，隔离以后，再把查到的每一类都重新检查一遍。这次隔离以后的检查只管 Mac 的目录，没有管别的虚拟机的存储。

几个 runner 共用同一个主目录，如果工具写缓存用的是原子操作，这种缓存就可以共用，靠解压来恢复的缓存就不行。

OrbStack 有些设置要重启 OrbStack 才会生效，所以安装脚本会先读当前的值，有变化才重启。这类问题更通用的说法，见 [[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]。

定时脚本的输出如果都丢掉了，脚本就得自己把失败写进文件。这里要是心跳没发出去，只有那份日志里会留下记录。见 [[zh/Agents/cron-script-silent-death-under-set-e|cron-script-silent-death-under-set-e]]。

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
