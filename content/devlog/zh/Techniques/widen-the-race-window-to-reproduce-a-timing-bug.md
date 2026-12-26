---
type: trick
date: 2026-12-20
tags: [debug, concurrency, db, postgres, testing]
aliases: [死锁本地复现不了, 加 sleep 复现竞态, 偶发并发问题必现, postgres 死锁]
---
# 撑大竞态窗口复现时序 bug

死锁或竞态在慢机器上出过一次、本地从来不出的时候，我不会循环跑测试碰运气，而是找出对方必须插进来的那两步，用 sleep 把己方停在两步之间。这样窗口从几毫秒变成几秒，失败就成了必现（[[zh/Glossary/repro|repro]]）。

PostgreSQL 死锁的话，这两步就是己方先后两次加锁。我会改写夹在中间的那个调用，让它先 sleep，再打印谁持有什么锁，然后才继续。来源案例里的临时文件没留下，所以下面的代码是个示意。

```python
def held_drop_index(self, index, **kw):
    original(self, index, **kw)
    if index.name == "ix_task_floefd_run_dispatch":
        time.sleep(3)
        print(connection.exec_driver_sql(
            "SELECT l.pid, l.relation, c.relname, l.mode, l.granted, a.query "
            "FROM pg_locks l JOIN pg_stat_activity a USING (pid) "
            "LEFT JOIN pg_class c ON c.oid = l.relation"
        ).all())
```

打印出来的结果里有另一个进程正在跑的查询，靠它就能认出对方是谁，`deadlock detected` 报错里看不到这个。

然后把同一个强制测试再跑两遍。

- 在不含被审查改动的基线分支上跑，看是不是这个改动引起的；
- 带上拟定的修复跑，窗口照样撑着，必须通过。

## 相关

- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[zh/Glossary/repro|repro]]
