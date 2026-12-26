---
type: case-debug
date: 2026-12-20
tags: [debug, backend, db, postgres, alembic, pytest, ci]
aliases: [偶发死锁, 本地过 CI 挂, 数据库回退版本报错, 后台调度抢表锁, 测试时好时坏]
status: solved
publish: true
---
# 迁移往返测试只在慢 CI 上死锁

有个 PostgreSQL 测试在本地每次都过，到了 [[zh/Glossary/CI-CD|CI]] 上却报死锁，也就是两个事务互相等着对方手里的锁。正在测的这个 [[zh/Glossary/PR|PR]] 刚加了读数据库的后台线程，所以我最先怀疑的就是它，查下来它根本没参与。

问题其实出在测试自己身上。它在应用还跑着的时候，把数据库的表结构回退到旧版本。而应用里有个负责调度的后台循环，启动 2.0 s 后开始干第一轮活，这一轮要锁两张表，顺序跟回退正好相反。本地这个测试约 1.3 s 就跑完了，等不到第一轮，所以只有慢的 CI 机器才会撞上。这个死锁在主分支上早就有了，修法是回退之前先把调度循环停掉。

## 现象

```
sqlalchemy.exc.OperationalError: (psycopg.errors.DeadlockDetected) deadlock detected
DETAIL:  Process 6028 waits for AccessExclusiveLock on relation 337233 of database 16384; blocked by process 6031.
Process 6031 waits for AccessShareLock on relation 338945 of database 16384; blocked by process 6028.
1 failed, 3297 passed in 949.11s (0:15:49)
```

出错的是某个旧迁移的回退，并不是这个 PR 新加的那个。直接跑这个测试，在本地复现不出来，循环跑了 25 次全过，每次 1.23-1.65 s。

## 原因

我先查的是 PR 自己加的线程。它会在上传之后去读文件的零件清单，我猜是它在某张表上拿着共享锁，而回退要独占那张表。不过当时手里没有证据，我就没去重跑，因为重跑要是绿了，真有缺陷也看不见了。我把问题交给了 subagent，要它带三样东西回来：另一个连接到底是谁的证据、本地复现、最小修复。

结果那个线程在这个测试里根本跑不起来。测试的公共设置关掉了它依赖的功能，这个 PR 自己还加了 fixture，把给线程派活的调用换成空壳，免得它干扰别的测试做清理。

接着要弄清报错里那两个 relation 编号是哪两张表。subagent 对出来，一张是执行记录表，一张是 FloEFD 运行表，它用的命令没留下。这两张表 PR 都没碰过。所以另一个进程一定是在读运行表，而且手里已经拿着执行记录表的锁。

这个进程就是调度循环。它先等 2.0 s，然后开始一轮，其中 FloEFD 那部分上来先用一条语句修旧标记：

```sql
UPDATE wf_executions SET status = 'bound', recovery_reason = NULL
WHERE status = 'recovery_needed' AND ... AND EXISTS (SELECT run_id FROM task_floefd_runs WHERE ...)
```

PostgreSQL 会先锁执行记录表，再锁运行表。回退的顺序刚好反过来，而且整个在同一个事务里：它先删运行表上的索引，这会独占运行表，接着删运行表本身，这时还要独占执行记录表，因为有外键指过去。

![调度循环的更新语句拿着执行记录表的锁、等运行表，回退拿着运行表的锁、等执行记录表。](../../Diagrams/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.lock-cycle.svg)

| 进程 | 已持有 | 在等 |
| --- | --- | --- |
| 调度循环，正在执行更新 | `wf_executions` 上的 `RowExclusiveLock` | `task_floefd_runs` 上的 `AccessShareLock` |
| 回退，`DROP INDEX` 之后 | `task_floefd_runs` 上的 `AccessExclusiveLock` | `DROP TABLE` 要的 `wf_executions` 上的 `AccessExclusiveLock` |

为了证实，写了个临时测试，让回退在删索引和删表之间睡 3 s，趁这段时间把锁的情况打出来。这样每次都死锁，在 PR 上和纯主分支上都一样，另一个进程正是那条更新语句。也就是说，这个失败在 PR 之前就有了。

两边要撞上，测试得活到 2.0 s 那一轮开始，这只有在慢机器上才会发生。CI 上这个测试到底跑了多久没记下来，说它在那边超过了 2 s，是从死锁反推出来的。也正因为这样，这个失败每次冒出来，看着都像是当时正在跑 CI 的那个 PR 惹的。

## 修复

只改了测试，新增 17 行。新加的辅助函数会通知调度循环停下，并等它真的停了，在这个测试和另一个有同样隐患的测试里，都在回退之前先调用它。其实已经有两个测试是这样停调度循环的，辅助函数就是照着它们抄的。停掉以后，那个临时测试过了，下一次推送三个 PostgreSQL 分片也全过。

产品代码我没动，因为真实部署不会出现这种交错。部署脚本在升级表结构之前会先停掉两个服务，版本回滚也是恢复数据库快照，不跑这种回退。不过客户安装包的部署脚本没查。

另外还有条相关的路径，只是标了出来，没有复现。PR 自己的迁移在回退期间会一直独占任务表，有可能碰上调度循环的别的查询。同一个辅助函数也能防住这种情况。

## 经验

PR 的 CI 里出的失败，还不能算这个 PR 的失败。我一上来猜的就是它，可报错里那两张表 PR 根本没碰，要是先把编号对上表名，就不会去追那个错的假设了。

没查清原因的失败，先别重跑。这次重跑多半会过，那这个死锁就会一直留在主分支上。

测试要在跑着的应用底下改表结构，得先把应用的后台循环停掉。给 agent 的那条教训写在 [[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]。

复现不出来的时序 bug 可以硬逼出来：在两次加锁之间睡一会儿，趁这时候把锁列出来。同一个测试拿到基线分支上再跑一遍，就能知道是不是手上这个改动引起的。这套办法写在 [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]。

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
