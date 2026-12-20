---
type: case-debug
date: 2026-12-20
tags: [debug, backend, cache, python, pytest, review]
status: solved
publish: true
---
# Shared inventory skips new tasks after the sample's bytes changed

[[PR]] #1465 made every task reuse one parsed part inventory for the built-in short-blade sample, so that a new task would not wait for its own parse. The rule keyed on the file's SHA-256 digest, and it listed the digest the short-blade template registers. Three days earlier another PR had changed the sample's bytes, so new tasks bound a file with a different digest.

==The rule returned "private to this task" for the file every new task gets, with no error: a cache miss looks the same as a first read.== A pre-push review caught it before the merge. The fix then turned tests red in two files that were not in the local run.

## Observed symptoms

Nothing failed. The numbers that did not match:

| Item | Digest (SHA-256) | Size (bytes) |
| --- | --- | --- |
| Short-blade template, registered STEP | `a84118b98c21...` | 1,543,742 |
| Sample `short-blade-90d8070x98` as served to new tasks | `4721be0c6cbd...` | 1,543,158 |
| The same sample's `earlier` entry | `a84118b98c21...` | 1,543,742 |

The stake, from the dev journal of 12/14-12/19: 128 workbench reads, 65 of them cold, and 18 of the cold ones were the short-blade template parsed once per task (median 9.82 s each).

## Reproduction

The reviewer's check, as recorded in the review log (set comprehension elided there too):

```
_PRIVATE_SAMPLES['short-blade-90d8070x98'].digest in {t.step_sha256 …}   ->   False
```

The rule at that head (`4298095fb`, `structure_samples.py:58`):

```python
def inventory_scope(task_id: str, digest: str, size_bytes: int) -> str | None:
    shipped = any(
        (sample.digest, sample.size_bytes) == (digest, size_bytes)
        for sample in SHIPPED_SAMPLES.values()
    )
    is_template = any(template.step_sha256 == digest for template in STRUCTURE_TEMPLATES.values())
    return None if shipped or is_template else task_id
```

`None` means shared. The short-blade samples lived in a third table, `_PRIVATE_SAMPLES` in `api/structure_assets.py`, which this rule never read.

## Investigation timeline

1. **The sharing rule shipped with a comment that said it worked.** Commit `6bb389df0` added the rule and this comment next to `_PRIVATE_SAMPLES`: "shared across tasks for a shipped sample or template digest (the short-blade template is one)". That commit's tests had no assertion on the digest a new task binds; the review in step 2 asked for one.

2. **Pre-push review, round 11, on `4298095fb`.** `BLOCKERS=0`, one suggestion: the sample now served is cached per task, which contradicts the comment and the commit message. The reviewer had traced both entry points that bind the sample to a new task (the `bind-sample` route and the web client's `SHORT_BLADE_SAMPLE`) to `4721...`, and run the membership check above.

3. **Found when the bytes changed.**

   ```bash
   git log -S"4721be0c"
   ```

   Key output: `5cedcf186 2026-12-16 ... (#1398)`, a cleanup of assembly names inside the built-in sample. It updated the sample's entry and moved the old digest into `earlier`. The template kept `a84118b9...`. Nothing links the two tables.

4. **Fix, commit `97d8ee72e`.** The sample table moved into `structure_samples.py`, and the rule now accepts the current and earlier bytes of every built-in sample. Local run before pushing, the five files I judged related:

   ```bash
   pytest -n auto tests/test_inventory_scope.py tests/test_structure_assets.py tests/test_structure_codecad_http.py tests/test_codecad_inventory_cache.py tests/test_codecad_inventory_store.py
   ```

   Key output: `170 passed in 15.74s`. Review round 12: `BLOCKERS=0`. Pushed.

5. **[[CI-CD|CI]] red on that head.** Run 50554688574, "▒▒▒▒▒▒▒▒▒▒▒▒ PostgreSQL (3)": `2 failed, 3299 passed in 948.93s`.

   ```
   FAILED tests/test_codecad_chat_inventory.py::test_chat_joins_the_workbench_read_without_its_own_upload
   FAILED tests/test_formal_structured_edits.py::test_new_tasks_share_only_the_exact_shipped_sample_inventory
   ```

   Running those two files locally failed five tests: four in `test_codecad_chat_inventory.py` and the one in `test_formal_structured_edits.py`. Why the shard reported two and the local run five was not found.

6. **Both files depended on the old rule.**

   | File | Dependence |
   | --- | --- |
   | `test_codecad_chat_inventory.py` | its fixture STEP is the built-in sample's own bytes, read as a private upload; the `stack` fixture already emptied `STRUCTURE_TEMPLATES` for that reason, and now `PRIVATE_SAMPLES` made the file shared again |
   | `test_formal_structured_edits.py` | asserted the old rule outright: a sample served only by the task API is parsed once per task (`assert seen == [private.digest, private.digest]`) |

7. **A wrong turn in the test fix.** Appending a newline to the fixture bytes (`_STEP + b"\n"`) would have made the file private again. It failed with `StructuredCodeCadUnavailable` and was reverted.

8. **Test fix, commit `8ecce3680`.** Then the whole backend suite, before pushing:

   ```bash
   .venv/bin/python -m pytest -n auto -p no:cacheprovider -q
   ```

   Key output: `9974 passed, 269 skipped, 1 warning in 843.25s (0:14:03)`. CI on that head passed.

## Root cause

The rule recognised the sample through a digest copied into a second table (the template registry) instead of through the table that serves the file. PR #1398 changed the file and updated only the serving table. A digest-keyed rule has no failure mode other than "not found", so the mismatch produced one more cold read per task and nothing else.

## Fix

| Where on `main` | Change |
| --- | --- |
| `structure_samples.py:59` | `PRIVATE_SAMPLES` moved here from `api/structure_assets.py` |
| `structure_samples.py:76-84` | `inventory_scope` matches `(digest, size_bytes)` against the current entry and every `earlier` entry of all built-in samples, then against template digests |
| `tests/test_inventory_scope.py:22` | `test_the_short_blade_sample_new_tasks_bind_is_shared_in_its_current_and_earlier_bytes` |
| `tests/test_codecad_chat_inventory.py:105-106` | the `stack` fixture empties `PRIVATE_SAMPLES` as well as `STRUCTURE_TEMPLATES` |
| `tests/test_formal_structured_edits.py:233`, `:328-329` | renamed to `test_new_tasks_share_built_in_sample_inventories_and_uploads_stay_private`; now `assert seen == [private.digest]` |

```python
built_in = any(
    (digest, size_bytes) in ((sample.digest, sample.size_bytes), *sample.earlier)
    for sample in (*SHIPPED_SAMPLES.values(), *PRIVATE_SAMPLES.values())
)
```

The last table row changes a rule a test had pinned on purpose. It is safe because a shared read still starts from the task's own copy of the file, so a task without the file cannot obtain the inventory; the PR body says so, for the owner to accept or reject.

After the merge, on dev, a second and a third task on the short-blade sample answered in 0.04-0.15 s with no `POST /v1/inventory`.

## Lessons and small tricks

- **Test a digest-keyed rule with the identity the entry point hands out**, here whatever `bind-sample` gives a new task, not with a value copied from the registry the rule reads. Lesson for agents: [[digest-keyed-rules-go-stale-when-the-file-bytes-change]].
- **A comment that states behaviour is a claim someone can check in one line.** The reviewer did, and that one line was the whole finding.
- **Choosing tests by file name missed both files that mattered.** One used the sample's bytes as a fixture under another name; the other pinned the old rule. A search for the sample table and the sample id across `tests/` would have listed them. Lesson for agents: [[pick-pre-push-tests-by-what-reads-the-changed-rule]].
- **A suggestion-level review finding can be the most important one.** This one decided whether the per-task short-blade reads, 18 of the 65 measured cold reads, went away for new tasks.

## Related
- [[digest-keyed-rules-go-stale-when-the-file-bytes-change]]
- [[pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[test-fixture-must-not-suppress-the-path-under-test]]
- [[config-on-disk-is-not-config-in-effect]]
- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
