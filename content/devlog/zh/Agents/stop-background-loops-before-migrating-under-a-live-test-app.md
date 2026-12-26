---
type: agent-lesson
date: 2026-12-20
tags: [testing, db, postgres, migrations, concurrency]
aliases: [迁移测试在 CI 死锁, 后台循环没停, downgrade 卡住, 慢机器才死锁]
---
# 测试改 schema 前先停应用的后台循环

**错误**：一个迁移往返测试在测试客户端的应用还在运行时调用了 `command.downgrade(...)`。应用的 dispatcher（调度循环）启动 2.0 s 后跑第一轮 tick，执行 `UPDATE wf_executions ... EXISTS (SELECT ... FROM task_floefd_runs)`；downgrade 先删 `task_floefd_runs` 上的索引，再删这张表，而删表要通过外键锁 `wf_executions`。本地这个测试 1.23-1.65 s 就跑完，碰不上那轮 tick；到了慢的 CI 分片上就死锁了。最先怀疑的是正在跑 CI 的那个 PR，它加了个后台读库线程；可这个测试里，配置和一个 autouse fixture 都把它关掉了。

**根因**：两个事务以相反的顺序拿同样两张表的锁，只要测试活过 dispatcher 的第一个间隔，两边就会撞上。失败与否取决于 runner 快慢，所以当时哪个 PR 在跑 CI，它就出现在哪个 PR 上。

**以后的规则**：
- 测试要对运行中的应用正在用的数据库跑 DDL 或 Alembic upgrade、downgrade 时，先停掉应用的后台循环：设置它的 stop event，再等循环任务结束（这里是 `tests/test_step_prediction.py` 里的 `stop_background_pumps(client)`）。
- 碰到 `deadlock detected`，先把 `DETAIL` 行里两个 relation OID 对上表名，再提假设。改动没碰的表，说明问题不在改动。
- 别为了看能不能变绿去重跑红掉的 job。在两次加锁之间 sleep，把交错强制出来，并在基线分支上也跑一遍这个强制测试。

**来源**：[[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
