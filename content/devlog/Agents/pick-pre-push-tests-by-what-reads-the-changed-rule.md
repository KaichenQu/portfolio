---
type: agent-lesson
date: 2026-12-20
tags: [testing, ci, review]
aliases: [local tests passed CI failed, chose tests by file name, missed tests after changing behaviour]
---
# Pick pre-push tests by what reads the changed rule, not by file name

**Mistake**: after widening a sharing rule to cover a built-in sample, the local run covered the five test files whose names matched the change (170 passed) and the push went out. CI failed in two other files: one used the sample's bytes as its fixture for a "private upload", the other asserted the old rule on purpose. A local run of those two files failed five tests.

**Root cause**: the rule's result changed for every test whose fixture matches it. The file names I chose by show where the rule is defined; the two tests that assumed its old result are named after other features.

**Rule going forward**:
- Before choosing tests for a rule change, search `tests/` for the registry, the ids and the fixture files the rule matches, and for assertions that state the old result. Run every file that hits.
- When the change alters what an existing rule returns, as opposed to adding a new path, run the package's whole suite once before the push. It took 14 minutes here; the red CI round cost more.
- A test that pinned the old rule on purpose is a decision someone made. Change it in its own commit and state in the PR body why the new result is safe.
- Import-graph selection never helps here: `vp test related` picks tests by what they import, so a repo-wide scan test that reads every source file from disk (and imports none of them) is never selected. It only fails in CI. When a change moves values between files, ask which tests locate them by scanning disk rather than importing.

**Source**: [[2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]], [[2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]] (the `statusLabels.test.ts` miss after the pre-push hook passed locally)
