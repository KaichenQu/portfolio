---
type: agent-lesson
date: 2026-12-01
tags: [sqlite, db, migrations, backend]
aliases: [回滚后数据不见了, 索引改了没生效, 回填只跑一次, 数据库降级再升级]
---
# SQLite 迁移要扛住回滚与 INDEXED BY 定义漂移

**错误**：独立审查在一次 95 提交发布里拦下两处 SQLite 迁移隐患。第一处：新增资格标志 `has_pool_record` 只在 `ALTER TABLE ADD COLUMN` 那次打开时回填；回滚到旧镜像写入新行、再重新发版后，这些行的标志停在 0，静默掉出人才库匹配。第二处：查询用 `INDEXED BY` 锁死索引名，迁移却只跑 `CREATE INDEX IF NOT EXISTS`，库里留着同名旧定义索引时，查询直接报 `no query solution`。

**根因**：
- 绑在建列动作上的一次性回填默认发版只会往前走，没考虑回滚期间旧代码写进来的行。
- `CREATE INDEX IF NOT EXISTS` 只认索引名，不核对列和 `WHERE` 条件，而 `INDEXED BY` 要求指定索引真能覆盖当前查询计划。

**以后的规则**：
- 派生迁移标志放在迁移事务里每次开库都幂等刷新（只更新值不一致的行），测试要模拟旧代码写入默认值后重新开库。
- 只要查询用了 `INDEXED BY`，开库时拿声明的索引 DDL 对照 `SELECT name, sql FROM sqlite_schema WHERE type = 'index'`，SQL 不一致就先 `DROP INDEX` 再重建，并配一条先造旧形态索引的回归测试。
