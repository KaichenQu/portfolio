---
type: agent-lesson
date: 2026-12-01
tags: [sqlite, db, migrations, backend]
aliases: [rows vanish after rollback redeploy, old index definition not updated, backfill only ran once]
---
# SQLite migrations must survive rollbacks and `INDEXED BY` definition drift

**Mistake**: two SQLite migration defects surfaced in independent review of a 95-commit release. First, a new eligibility flag (`has_pool_record`) was backfilled only on the open that ran `ALTER TABLE ADD COLUMN`; after rolling back to the previous image and redeploying, rows inserted by the old image stayed at 0 and silently vanished from pool matching. Second, queries pinned index names with `INDEXED BY`, while `_migrate` only ran `CREATE INDEX IF NOT EXISTS`, so an existing index with an older definition makes the pinned query fail with `no query solution`.

**Root cause**:
- One-shot backfills tied to column creation assume deploys only move forward; a rollback writes rows under the old schema that the new column never sees again.
- `CREATE INDEX IF NOT EXISTS` checks only the index name, not its columns or `WHERE` predicate, whereas `INDEXED BY` requires the named index to satisfy the query plan.

**Rule going forward**:
- Refresh derived migration columns idempotently on every store open inside the migration transaction (updating only rows whose value differs), and test the rollback path by inserting a row with the old default and reopening the store.
- When any query uses `INDEXED BY`, compare each declared index DDL against `SELECT name, sql FROM sqlite_schema WHERE type = 'index'` on open; drop and recreate any index whose stored SQL differs, with a test that plants a stale index first.

Source: [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]]
