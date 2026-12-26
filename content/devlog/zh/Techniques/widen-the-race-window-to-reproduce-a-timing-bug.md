---
type: trick
date: 2026-12-20
tags: [debug, concurrency, db, postgres, testing]
aliases: [死锁本地复现不了, 加 sleep 复现竞态, 偶发并发问题必现, postgres 死锁]
---
# 撑大竞态窗口复现时序 bug

有的死锁或竞态在慢机器上出过一次，在本地却从来不出。碰到这种问题，我不会循环跑测试碰运气，而是先弄清楚，对方要在我这边哪两步之间插进来才会出错，再加 sleep，让我这边走完第一步先停一会儿。这样留给对方插进来的时间，也就是竞态窗口，从几毫秒变成几秒，每次跑都会失败，问题就能稳定复现了（[[zh/Glossary/repro|repro]]）。

要是 PostgreSQL 死锁，这两步就是我这边先后两次加锁。我会改写夹在中间的那个调用，让它先 sleep，再打印谁持有什么锁，然后才继续。来源案例里的临时文件没留下，所以下面的代码只是示意。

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

然后把这个加了 sleep 的测试再跑两遍。

- 一遍在基线分支上跑，不带正在审查的改动，看问题是不是这个改动引起的；
- 一遍带上准备用的修复跑，sleep 照样留着，这次必须通过。

## 相关

- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[zh/Glossary/repro|repro]]
