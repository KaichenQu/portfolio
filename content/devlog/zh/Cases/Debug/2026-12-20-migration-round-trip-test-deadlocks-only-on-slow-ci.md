---
type: case-debug
date: 2026-12-20
tags: [debug, backend, db, postgres, alembic, pytest, ci]
aliases: [偶发死锁, 本地过 CI 挂, 数据库回退版本报错, 后台调度抢表锁, 测试时好时坏]
status: solved
publish: true
---
# 迁移往返测试只在慢 CI 上死锁

有个 PostgreSQL 测试在本地每次都过，到了 [[zh/Glossary/CI-CD|CI]] 上却报死锁，也就是两个事务互相等着对方手里的锁。正在测的这个 [[zh/Glossary/PR|PR]] 刚加了读数据库的后台线程，所以我最先怀疑的就是这个线程，查下来却跟它完全没有关系。

问题其实出在测试自己身上。应用还在跑，测试就把数据库的表结构回退到旧版本。而应用里有个负责调度的后台循环，启动 2.0 s 后会跑第一轮，这一轮要锁两张表，加锁的顺序跟回退正好相反。这个测试在本地约 1.3 s 就跑完了，那时候第一轮还没开始，所以只有在慢的 CI 机器上才会撞上。这个死锁在主分支上早就有了，修的办法是在回退之前先把调度循环停掉。

## 现象

```
sqlalchemy.exc.OperationalError: (psycopg.errors.DeadlockDetected) deadlock detected
DETAIL:  Process 6028 waits for AccessExclusiveLock on relation 337233 of database 16384; blocked by process 6031.
Process 6031 waits for AccessShareLock on relation 338945 of database 16384; blocked by process 6028.
1 failed, 3297 passed in 949.11s (0:15:49)
```

报错的时候，测试正在回退某个以前就有的迁移，不是这个 PR 新加的那个。在本地直接跑这个测试复现不出来，循环跑了 25 次都通过了，每次 1.23-1.65 s。

## 原因

我先查的是这个 PR 加的线程。文件上传以后，它会去读文件的零件清单，我猜是它占着某张表的共享锁，而回退要独占那张表。不过当时还没有证据，所以我没有去重跑 CI，因为万一重跑通过了，就算真有问题也看不出来了。我把问题交给了 subagent，让它交三样东西，一是证据，要能证明另一个连接是谁，二是本地的复现办法，三是最小的修复。

结果发现，那个线程在这个测试里根本不会跑。测试的公共设置关掉了它依赖的功能，而且这个 PR 自己还加了 fixture，把给线程派活的那个调用换成了什么都不做的假函数，免得线程影响别的测试做清理。

接着要弄清楚，报错里那两个 relation 编号对应的是哪两张表。subagent 查出来，一张是执行记录表，一张是 FloEFD 运行表，它用的是什么命令没有记下来。这两张表，这个 PR 都没有碰过。所以另一个进程一定是已经锁住了执行记录表，同时又要去读运行表。

这个进程就是调度循环。它先等 2.0 s，然后开始跑一轮，跑到 FloEFD 那部分，第一步就是用下面这条语句修正以前留下的标记：

```sql
UPDATE wf_executions SET status = 'bound', recovery_reason = NULL
WHERE status = 'recovery_needed' AND ... AND EXISTS (SELECT run_id FROM task_floefd_runs WHERE ...)
```

执行这条语句的时候，PostgreSQL 会先锁执行记录表，再锁运行表。回退的顺序刚好反过来，而且所有步骤都在同一个事务里。它先删运行表上的索引，这一步会独占运行表。接着它删运行表本身，因为运行表有外键指向执行记录表，所以这一步还要独占执行记录表。

![调度循环的更新语句拿着执行记录表的锁、等运行表，回退拿着运行表的锁、等执行记录表。](../../Diagrams/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.lock-cycle.svg)

| 进程 | 已持有 | 在等 |
| --- | --- | --- |
| 调度循环，正在执行更新 | `wf_executions` 上的 `RowExclusiveLock` | `task_floefd_runs` 上的 `AccessShareLock` |
| 回退，`DROP INDEX` 之后 | `task_floefd_runs` 上的 `AccessExclusiveLock` | `DROP TABLE` 要的 `wf_executions` 上的 `AccessExclusiveLock` |

为了证实这个判断，写了个临时测试，让回退在删索引和删表之间停 3 s，趁这段时间把当时有哪些锁打印出来。这样一来每次都会死锁，在这个 PR 上和没改过的主分支上都一样，而且另一个进程正在执行的就是那条更新语句。也就是说，在这个 PR 之前，这个问题就已经有了。

第一轮要等 2.0 s 才开始，这时候测试还没跑完，两边才会撞上，而测试只有在慢机器上才会跑这么久。这个测试在 CI 上到底跑了多久没记下来，说它超过了 2 s，是从死锁反推出来的。也正因为这样，每次出现这个失败，看着都像是当时正在跑 CI 的那个 PR 引起的。

## 修复

这次只改了测试，新增 17 行。新加的辅助函数会通知调度循环停下来，并且一直等到它真的停了。这个测试，还有另一个有同样隐患的测试，现在都会在回退之前先调用它。其实之前已经有两个测试是这样停掉调度循环的，辅助函数就是照着它们写的。停掉调度循环以后，那个临时测试通过了，下一次推送，三个 PostgreSQL 分片也都通过了。

产品代码我没动，因为真正部署的时候，调度循环和回退不会同时在跑。部署脚本会先停掉两个服务，再升级表结构，要回滚版本也是恢复数据库快照，不会去跑这种回退。不过客户安装包的部署脚本没有查。

另外还有个类似的隐患，只是标了出来，没有复现。这个 PR 自己的迁移在回退的时候会一直独占任务表，有可能跟调度循环的其他查询撞上。同一个辅助函数也能避免这种情况。

## 经验

PR 的 CI 失败了，不一定就是这个 PR 的问题。我一开始就猜是它，可是报错里的那两张表，这个 PR 根本没碰过。要是我先查清那两个编号对应哪两张表，就不会顺着错的假设查下去了。

CI 失败了，在查清原因之前先不要重跑。这次要是重跑，多半会通过，这个死锁就会一直留在主分支上。

测试要是在应用还跑着的时候改表结构，就得先把应用的后台循环停掉。写给 agent 看的那条教训在 [[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]。

有些 bug 跟时机有关，平时复现不出来，可以在两次加锁之间加一段等待，逼它出现，再趁这段时间把当时的锁列出来。把同一个测试拿到改动之前的分支上再跑一遍，就能知道是不是手上这个改动引起的。这套办法写在 [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]。

## 参考

- 修复跟着 PR #1465 一起合并
- 辅助函数是 `tests/test_step_prediction.py` 里的 `stop_background_pumps`，另一处调用在 `tests/test_step_volume.py`
- 调度循环在 `services/execution_dispatcher.py`，那条更新语句在 `services/task_floefd_runs.py` 的 `pump` 里
- 回退的代码在 `20261213_0553_task_floefd_registrations_and_runs.py`
- 睡 3 s 是通过 patch `alembic.ddl.impl.DefaultImpl.drop_index` 加进去的，锁的列表是 `pg_locks` 关联 `pg_stat_activity`

## 相关

- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]
- [[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cases/Debug/2026-11-05-requests-hang-then-fail-in-500-batches|2026-11-05-requests-hang-then-fail-in-500-batches]]
- [[zh/Cases/Debug/2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed|2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
- [[zh/Glossary/repro|repro]]
