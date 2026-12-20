---
type: case-debug
date: 2026-12-20
tags: [debug, backend, db, postgres, alembic, pytest, ci]
status: solved
publish: true
---
# 迁移往返测试只在慢 CI 上死锁

[[zh/Glossary/PR|PR]] #1465 跑 [[zh/Glossary/CI-CD|CI]] 时，有个 PostgreSQL 测试报 `deadlock detected`（死锁），本地每次都过。这个 PR 加了个读数据库的后台线程，最先怀疑的就是它，结果它根本没参与。

==测试在应用还在运行时做 downgrade（把 schema 回退到旧版本）。应用的 dispatcher（调度循环）启动 2.0 s 后跑第一轮 tick，这一轮拿两张表的锁，顺序跟 downgrade 正好相反。== 本地这个测试约 1.3 s 就跑完，等不到第一轮 tick。这个死锁在 `main` 上早就有了；修法是 downgrade 之前先停掉 dispatcher。

## 现象

job "▒▒▒▒▒▒▒▒▒▒▒▒ PostgreSQL (3)"，run 50546849739，PR head `4e02466d1`，2026-12-19 约 22:40 UTC：

```
FAILED tests/test_step_prediction.py::test_step_postgres_frozen_history_asset_protection_and_migration_roundtrip[postgres] - sqlalchemy.exc.OperationalError: (psycopg.errors.DeadlockDetected) deadlock detected
DETAIL:  Process 6028 waits for AccessExclusiveLock on relation 337233 of database 16384; blocked by process 6031.
Process 6031 waits for AccessShareLock on relation 338945 of database 16384; blocked by process 6028.
HINT:  See server log for query details.
1 failed, 3297 passed in 949.11s (0:15:49)
```

traceback 停在一个已有迁移的 downgrade 上，不是 PR 新加的那个：

```
command.downgrade(config, "20261013_0044")
versions/20261213_0553_task_floefd_registrations_and_runs.py:220: in downgrade
op.drop_table  ->  DROP TABLE task_floefd_runs
```

## 复现

直接跑这个测试，本地复现不了：循环跑 25 次全过，每次 1.23-1.65 s。

只要让 downgrade 停在 `DROP INDEX` 和 `DROP TABLE` 之间，每次都能复现。临时测试 patch 了 `alembic.ddl.impl.DefaultImpl.drop_index`：删掉 `ix_task_floefd_run_dispatch` 后睡 3 s，打印 `pg_locks` 关联 `pg_stat_activity` 的结果，再让 downgrade 接着跑：

```bash
PYTHONPATH=tests .venv/bin/python -m pytest -p no:cacheprovider -p conftest -s -q --rootdir . -c pyproject.toml $TMPDIR/dl/test_deadlock_window.py
```

在不含这个 PR 的 `main` 干净导出（`f999a42b4`）上：

```
(1422027, 14042785, 'task_floefd_runs', 'AccessShareLock', False, 'UPDATE wf_executions SET status=$1::VARCHAR, recovery_reason=$2::VARCHAR WHERE wf_executions.status = $3::VARCHAR AND wf_executions.recovery_reason...
(1422027, 14041955, 'wf_executions', 'RowExclusiveLock', True, 'UPDATE wf_executions ...
DETAIL:  Process 1422020 waits for AccessExclusiveLock on relation 14041955 of database 16384; blocked by process 1422027.
Process 1422027 waits for AccessShareLock on relation 14042785 of database 16384; blocked by process 1422020.
1 failed in 5.52s
```

这套办法整理成了 [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]。

## 排查过程

1. **先怀疑 PR 自己的后台预读。** 这个 PR 在上传后起一个线程，读文件的零件清单（inventory），失败的 job 又正好是这个 PR 的。我猜这个线程在 `tasks` 上拿着共享锁，downgrade 却要排他锁。当时还没有证据，所以没重跑 job：重跑变绿，会把真缺陷藏起来。问题交给了一个 subagent，要它带回三样东西：另一个连接是谁的证据、本地复现、最小修复。

2. **这个测试里预读根本跑不起来。** 两行代码把它排除了：

   | 位置 | 作用 |
   | --- | --- |
   | `tests/conftest.py:41` | `os.environ["▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒"] = "false"`；structure 没开启时，预读直接返回 |
   | `tests/conftest.py:173-178` | autouse fixture `no_inventory_read_ahead` 把 `InventoryReadAhead.submit` 换成 `lambda self, read: False` |

   第二行是这个 PR 自己加的 fixture，为的是不让预读干扰别的测试清理 schema。

3. **把两个 relation 对上表名。** CI 报错里，relation 337233 是 `wf_executions`，338945 是 `task_floefd_runs`（这是 subagent 对出来的，它用的命令没留下）。两张表 PR 都没碰。在 `task_floefd_runs` 上等 `AccessShareLock`（读表时拿的最弱一级表锁）的那个进程，只能是读这张表、而且已经在 `wf_executions` 上拿了锁的读者。

4. **找到这个读者。** dispatcher 循环（`services/execution_dispatcher.py:194`）先等 `interval_seconds = 2.0`，再在线程里跑一轮 tick。它的 FloEFD tick 调用 `pump`（`services/task_floefd_runs.py:1115`），`pump` 先用一条语句修复旧标记：

   ```
   UPDATE wf_executions SET status = 'bound', recovery_reason = NULL
   WHERE status = 'recovery_needed' AND ... AND EXISTS (SELECT run_id FROM task_floefd_runs WHERE ...)
   ```

   PostgreSQL 先锁 `wf_executions`（`RowExclusiveLock`，写行时拿的表级锁），再锁 `task_floefd_runs`（`AccessShareLock`）。

5. **读 downgrade。** `20261213_0553_task_floefd_registrations_and_runs.py` 里的 `downgrade()` 在一个事务里跑完（`migrations/env.py:87`）。`op.drop_index(..., table_name="task_floefd_runs")` 在 `task_floefd_runs` 上拿 `AccessExclusiveLock`（表级排他锁，DDL 要的那种）。接着 `op.drop_table("task_floefd_runs")` 还要 `wf_executions` 上的 `AccessExclusiveLock`，因为这张表有指向它的外键（`fk_task_floefd_execution_run`）。顺序跟第 4 步正好相反。

6. **直接循环跑：不失败。** 本地 25 次都过，每次 1.23-1.65 s。dispatcher 第一轮 tick 在 2.0 s，所以本地 pump 还没跑，应用就已经关了。CI 上这个测试跑了多久没记下来；说它在那边超过了 2 s，是从死锁反推的。

7. **把窗口撑大。** 在 `DROP INDEX` 和 `DROP TABLE` 之间睡 3 s 后，PR head 和纯 `main` 上都死锁了，锁快照显示另一个进程正是那条 `UPDATE wf_executions` 语句（见「复现」）。**这个失败在 PR 之前就有。**

8. **先停 dispatcher。** 同一个临时测试，在 downgrade 前停掉 dispatcher 就过了，锁快照里只剩 autovacuum。

## 根因

两个事务以相反的顺序拿同样两张表的锁，测试又让它们撞到了一起：

![pump 的 UPDATE 持有 wf_executions 并等待 task_floefd_runs，downgrade 持有 task_floefd_runs 并等待 wf_executions。](../../Diagrams/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci.lock-cycle.svg)

| 进程 | 已持有 | 在等 |
| --- | --- | --- |
| Pump，`UPDATE wf_executions ... EXISTS (task_floefd_runs)` | `wf_executions` 上的 `RowExclusiveLock` | `task_floefd_runs` 上的 `AccessShareLock` |
| Downgrade，`DROP INDEX` 之后 | `task_floefd_runs` 上的 `AccessExclusiveLock` | `DROP TABLE` 要的 `wf_executions` 上的 `AccessExclusiveLock` |

要撞上，测试得活到 dispatcher 2.0 s 那轮 tick。只有慢 runner 上才会这样，所以这个失败看起来总跟当时在跑 CI 的那个 PR 有关。

## 修复

只改测试，新增 17 行，随 PR #1465 合入：

| 文件 | 改动 |
| --- | --- |
| `tests/test_step_prediction.py:557` | 新 helper `stop_background_pumps(client)`：设置 `app.state.execution_dispatcher_stop`，再通过 `client.portal.call` 等 `app.state.execution_dispatcher_task` 结束 |
| `tests/test_step_prediction.py:1447` | 在 `command.downgrade(config, "20261013_0044")` 之前调用它 |
| `tests/test_step_volume.py:714` | 在 `command.downgrade(config, "20261014_0046")` 之前同样调用，这里有一样的隐患 |

已有两个测试这样停 dispatcher（`tests/test_execution_api.py:19-24`、`tests/test_trial_api_gate.py:110-115`），helper 照抄了它们。下一个 head（`c3836cd54`）上三个 PostgreSQL 分片全过。

产品代码没动，因为真实部署不会出现这种交错：`deploy/trial/receive.sh:720-727` 在 `alembic upgrade head` 之前先停掉两个 unit，回滚是恢复 `pg_dump` 快照，不跑 downgrade。客户安装包的部署脚本没查。

还有一条相关路径标了出来，没复现：PR 自己的迁移 `20261219_0557` 在 downgrade 期间持有 `tasks` 上的 `AccessExclusiveLock`，可能碰上 dispatcher 的别的查询。同一个 helper 也覆盖了它。

## 经验与技巧

- **PR 的 CI 里出的失败，还不能算这个 PR 的失败。** `DETAIL` 行里的 relation 编号指向两张 PR 没碰的表。先把编号对上表名，就能跳过那个错误的假设。
- **先不重跑是对的。** 重跑多半会过，死锁就会一直留在 `main` 上。
- **测试要在运行中的应用底下改 schema，得先停掉应用的后台循环。** 给 agent 的教训：[[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]。
- **复现不了的时序 bug 可以硬逼出来**：在两次加锁之间 sleep，sleep 期间导出 `pg_locks`，见 [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]。同一个强制测试在基线分支上再跑一遍，就能判断是不是被审查的改动引起的。

## 相关

- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]
- [[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cases/Debug/2026-11-05-requests-hang-then-fail-in-500-batches|2026-11-05-requests-hang-then-fail-in-500-batches]]
- [[zh/Cases/Debug/2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed|2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
- [[zh/Glossary/repro|repro]]
