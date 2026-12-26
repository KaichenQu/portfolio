---
type: case-debug
date: 2026-12-20
tags: [debug, backend, db, postgres, alembic, pytest, ci]
aliases: [偶发死锁, 本地过 CI 挂, 数据库回退版本报错, 后台调度抢表锁, 测试时好时坏]
status: solved
publish: true
---
# 迁移往返测试只在慢 CI 上死锁

[[zh/Glossary/PR|PR]] #1465 的 [[zh/Glossary/CI-CD|CI]] 红了，有个 PostgreSQL 测试报 `deadlock detected`，可本地每次都过。这个 PR 刚加了读数据库的后台线程，所以我最先怀疑的就是它，查下来它根本没参与。

问题其实出在测试自己身上。它在应用还跑着的时候做 downgrade，也就是把 schema 回退到旧版本，而应用里负责调度的循环 dispatcher 启动 2.0 s 后会跑第一轮 tick，这一轮要拿两张表的锁，顺序跟 downgrade 正好相反。本地这个测试约 1.3 s 就跑完了，等不到第一轮 tick，所以只有慢的 CI 才会中。这个死锁在 `main` 上早就有了，修法是 downgrade 之前先把 dispatcher 停掉。

## 现象

出问题的是 job "▒▒▒▒▒▒▒▒▒▒▒▒ PostgreSQL (3)"，run 50546849739，PR head `4e02466d1`，时间在 2026-12-19 22:40 UTC 前后：

```
FAILED tests/test_step_prediction.py::test_step_postgres_frozen_history_asset_protection_and_migration_roundtrip[postgres] - sqlalchemy.exc.OperationalError: (psycopg.errors.DeadlockDetected) deadlock detected
DETAIL:  Process 6028 waits for AccessExclusiveLock on relation 337233 of database 16384; blocked by process 6031.
Process 6031 waits for AccessShareLock on relation 338945 of database 16384; blocked by process 6028.
HINT:  See server log for query details.
1 failed, 3297 passed in 949.11s (0:15:49)
```

traceback 停在某个旧迁移的 downgrade 上，并不是这个 PR 新加的那个：

```
command.downgrade(config, "20261013_0044")
versions/20261213_0553_task_floefd_registrations_and_runs.py:220: in downgrade
op.drop_table  ->  DROP TABLE task_floefd_runs
```

## 复现

直接跑这个测试，在本地复现不出来，循环跑了 25 次全过，每次 1.23-1.65 s。

后来发现，只要让 downgrade 在 `DROP INDEX` 和 `DROP TABLE` 之间停一会儿，就每次都能复现。做法是写个临时测试，patch 掉 `alembic.ddl.impl.DefaultImpl.drop_index`，让它删完 `ix_task_floefd_run_dispatch` 之后睡 3 s，趁这段时间把 `pg_locks` 关联 `pg_stat_activity` 的结果打出来，再放 downgrade 接着跑：

```bash
PYTHONPATH=tests .venv/bin/python -m pytest -p no:cacheprovider -p conftest -s -q --rootdir . -c pyproject.toml $TMPDIR/dl/test_deadlock_window.py
```

在不含这个 PR 的 `main` 干净导出（`f999a42b4`）上跑，打出来的是这样：

```
(1422027, 14042785, 'task_floefd_runs', 'AccessShareLock', False, 'UPDATE wf_executions SET status=$1::VARCHAR, recovery_reason=$2::VARCHAR WHERE wf_executions.status = $3::VARCHAR AND wf_executions.recovery_reason...
(1422027, 14041955, 'wf_executions', 'RowExclusiveLock', True, 'UPDATE wf_executions ...
DETAIL:  Process 1422020 waits for AccessExclusiveLock on relation 14041955 of database 16384; blocked by process 1422027.
Process 1422027 waits for AccessShareLock on relation 14042785 of database 16384; blocked by process 1422020.
1 failed in 5.52s
```

这套办法后来单独写成了 [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]。

## 排查过程

1. 我先怀疑的是 PR 自己的后台预读。这个 PR 会在上传之后起线程去读文件的零件清单（inventory），失败的 job 又正好是它的，所以我猜是这个线程在 `tasks` 上拿着共享锁，而 downgrade 要的是排他锁。不过当时手里没有证据，我就没去重跑 job，因为重跑要是绿了，真有缺陷也看不见了。我把问题交给了 subagent，要它带三样东西回来：另一个连接到底是谁的证据、本地复现、最小修复。

2. 结果预读在这个测试里根本跑不起来，两行代码就把它排除了：

   | 位置 | 作用 |
   | --- | --- |
   | `tests/conftest.py:41` | `os.environ["▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒"] = "false"`；structure 没开启时，预读直接返回 |
   | `tests/conftest.py:173-178` | autouse fixture `no_inventory_read_ahead` 把 `InventoryReadAhead.submit` 换成 `lambda self, read: False` |

   第二行还是这个 PR 自己加的 fixture，本来是为了不让预读干扰别的测试清理 schema。

3. 接着要弄清 CI 报错里那两个 relation 是哪两张表。relation 337233 是 `wf_executions`，338945 是 `task_floefd_runs`，这是 subagent 对出来的，它用的命令没留下。这两张表 PR 都没碰过。所以在 `task_floefd_runs` 上等 `AccessShareLock` 的那个进程，一定是在读这张表，而且它手里已经拿着 `wf_executions` 上的锁。`AccessShareLock` 是读表时拿的最弱那级表锁。

4. 这个读者就是 dispatcher。它的循环（`services/execution_dispatcher.py:194`）先等 `interval_seconds = 2.0`，然后在线程里跑一轮 tick。其中 FloEFD 的 tick 会调 `pump`（`services/task_floefd_runs.py:1115`），而 `pump` 上来先用一条语句修旧标记：

   ```
   UPDATE wf_executions SET status = 'bound', recovery_reason = NULL
   WHERE status = 'recovery_needed' AND ... AND EXISTS (SELECT run_id FROM task_floefd_runs WHERE ...)
   ```

   PostgreSQL 执行它的时候会先锁 `wf_executions`，加的是 `RowExclusiveLock`，写行时都会加这个表级锁，然后才锁 `task_floefd_runs`，加的是 `AccessShareLock`。

5. 再回头读 downgrade。`20261213_0553_task_floefd_registrations_and_runs.py` 里的 `downgrade()` 整个在同一个事务里跑（`migrations/env.py:87`）。`op.drop_index(..., table_name="task_floefd_runs")` 先在 `task_floefd_runs` 上拿 `AccessExclusiveLock`，这是 DDL 要的表级排他锁。接下来 `op.drop_table("task_floefd_runs")` 还要 `wf_executions` 上的 `AccessExclusiveLock`，因为这张表有外键指过去（`fk_task_floefd_execution_run`）。顺序跟第 4 步刚好反过来。

6. 可是直接循环跑并不失败，本地 25 次都过，每次 1.23-1.65 s。原因是 dispatcher 的第一轮 tick 要到 2.0 s 才来，本地 pump 还没跑，应用就已经关了。CI 上这个测试到底跑了多久没记下来，说它在那边超过了 2 s，是从死锁反推出来的。

7. 那就把窗口撑大。在 `DROP INDEX` 和 `DROP TABLE` 之间睡 3 s 之后，PR head 和纯 `main` 上都死锁了，锁快照里的另一个进程正是那条 `UPDATE wf_executions` 语句（见「复现」）。也就是说，这个失败在 PR 之前就有了。

8. 最后验证修法。还是那个临时测试，在 downgrade 前先把 dispatcher 停掉，它就过了，锁快照里只剩 autovacuum。

## 根因

两个事务按相反的顺序去拿同样两张表的锁，测试又刚好让它们撞到了一起：

![pump 的 UPDATE 持有 wf_executions 并等待 task_floefd_runs，downgrade 持有 task_floefd_runs 并等待 wf_executions。](../../Diagrams/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.lock-cycle.svg)

| 进程 | 已持有 | 在等 |
| --- | --- | --- |
| Pump，`UPDATE wf_executions ... EXISTS (task_floefd_runs)` | `wf_executions` 上的 `RowExclusiveLock` | `task_floefd_runs` 上的 `AccessShareLock` |
| Downgrade，`DROP INDEX` 之后 | `task_floefd_runs` 上的 `AccessExclusiveLock` | `DROP TABLE` 要的 `wf_executions` 上的 `AccessExclusiveLock` |

要撞上，测试得活到 dispatcher 2.0 s 的那轮 tick，这只有在慢 runner 上才会发生。所以它每次冒出来，看着都像是当时正在跑 CI 的那个 PR 惹的。

## 修复

只改了测试，新增 17 行，跟着 PR #1465 一起合了：

| 文件 | 改动 |
| --- | --- |
| `tests/test_step_prediction.py:557` | 新 helper `stop_background_pumps(client)`：设置 `app.state.execution_dispatcher_stop`，再通过 `client.portal.call` 等 `app.state.execution_dispatcher_task` 结束 |
| `tests/test_step_prediction.py:1447` | 在 `command.downgrade(config, "20261013_0044")` 之前调用它 |
| `tests/test_step_volume.py:714` | 在 `command.downgrade(config, "20261014_0046")` 之前同样调用，这里有一样的隐患 |

其实已经有两个测试是这样停 dispatcher 的（`tests/test_execution_api.py:19-24`、`tests/test_trial_api_gate.py:110-115`），helper 就是照着它们抄的。下一个 head（`c3836cd54`）上三个 PostgreSQL 分片全过。

产品代码我没动，因为真实部署不会出现这种交错：`deploy/trial/receive.sh:720-727` 在 `alembic upgrade head` 之前会先停掉两个 unit，回滚也是恢复 `pg_dump` 快照，不跑 downgrade。不过客户安装包的部署脚本没查。

另外还有条相关的路径，只是标了出来，没有复现：PR 自己的迁移 `20261219_0557` 在 downgrade 期间会一直拿着 `tasks` 上的 `AccessExclusiveLock`，有可能碰上 dispatcher 的别的查询。同一个 helper 也能防住这种情况。

## 经验与技巧

PR 的 CI 里出的失败，还不能算这个 PR 的失败，可我一上来猜的就是它。其实 `DETAIL` 那行的 relation 编号指向的两张表，PR 根本没碰，要是先把编号对上表名，就不会去追那个错的假设了。

不过当时没有马上重跑，这是对的。重跑多半会过，那这个死锁就会一直留在 `main` 上。

以后凡是测试要在跑着的应用底下改 schema，都得先把应用的后台循环停掉。给 agent 的那条教训写在 [[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]。

还有，复现不出来的时序 bug 是可以硬逼出来的：在两次加锁之间 sleep，趁 sleep 把 `pg_locks` 导出来，具体见 [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]。同一个强制测试拿到基线分支上再跑一遍，就能知道是不是手上这个改动引起的。

## 相关

- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]
- [[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cases/Debug/2026-11-05-requests-hang-then-fail-in-500-batches|2026-11-05-requests-hang-then-fail-in-500-batches]]
- [[zh/Cases/Debug/2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed|2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
- [[zh/Glossary/repro|repro]]
