---
type: case-debug
date: 2026-12-20
tags: [debug, backend, cache, python, pytest, review]
aliases: [cache never hits, hardcoded file hash stale, every task parses again, silent cache miss]
status: solved
publish: true
---
# Shared inventory skips new tasks after the sample's bytes changed

[[PR]] #1465 was meant to make every task reuse one parsed part inventory for the built-in short-blade sample, so that a new task wouldn't wait for its own parse. But for the file every new task gets, the rule returned "private to this task", and there was no error at all, because a cache miss looks the same as a first read.

The rule keyed on the file's SHA-256 digest and listed the digest the short-blade template registers, while another PR had changed the sample's bytes three days earlier, so new tasks bound a file with a different digest. A pre-push review caught it before the merge, and the fix was to accept the current and earlier bytes of every built-in sample. That fix then turned tests red in two files I hadn't run locally.

## Observed symptoms

Nothing failed. It was only these numbers that didn't match:

| Item | Digest (SHA-256) | Size (bytes) |
| --- | --- | --- |
| Short-blade template, registered STEP | `a84118b98c21...` | 1,543,742 |
| Sample `short-blade-90d8070x98` as served to new tasks | `4721be0c6cbd...` | 1,543,158 |
| The same sample's `earlier` entry | `a84118b98c21...` | 1,543,742 |

The dev journal of 12/14-12/19 shows what was at stake. There were 128 workbench reads, 65 of them cold, and 18 of the cold ones were the short-blade template parsed once per task (median 9.82 s each).

## Reproduction

This is the reviewer's check as the review log records it, with the set comprehension elided there too.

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

Returning `None` means shared. The short-blade samples actually lived in a third table, `_PRIVATE_SAMPLES` in `api/structure_assets.py`, and this rule never read it.

## Investigation timeline

1. The sharing rule shipped with a comment that said it worked. Commit `6bb389df0` added the rule, and next to `_PRIVATE_SAMPLES` it added "shared across tasks for a shipped sample or template digest (the short-blade template is one)". That commit's tests had no assertion on the digest a new task binds, and the review in step 2 asked for one.

2. Round 11 of the pre-push review ran on `4298095fb` and came back `BLOCKERS=0` with one suggestion, that the sample now served is cached per task, which contradicts the comment and the commit message. The reviewer had traced both entry points that bind the sample to a new task (the `bind-sample` route and the web client's `SHORT_BLADE_SAMPLE`) to `4721...`, and had run the membership check above.

3. The next thing was to find when the bytes changed:

   ```bash
   git log -S"4721be0c"
   ```

   The key output is `5cedcf186 2026-12-16 ... (#1398)`, a cleanup of assembly names inside the built-in sample. It updated the sample's entry and moved the old digest into `earlier`, but the template kept `a84118b9...`, since nothing links the two tables.

4. The fix was commit `97d8ee72e`. The sample table moved into `structure_samples.py`, and the rule now accepts the current and earlier bytes of every built-in sample. Before pushing I ran the five files I judged related:

   ```bash
   pytest -n auto tests/test_inventory_scope.py tests/test_structure_assets.py tests/test_structure_codecad_http.py tests/test_codecad_inventory_cache.py tests/test_codecad_inventory_store.py
   ```

   That gave `170 passed in 15.74s`, review round 12 said `BLOCKERS=0`, and it was pushed.

5. Then [[CI-CD|CI]] went red on that head. In run 50554688574, "▒▒▒▒▒▒▒▒▒▒▒▒ PostgreSQL (3)" reported `2 failed, 3299 passed in 948.93s`.

   ```
   FAILED tests/test_codecad_chat_inventory.py::test_chat_joins_the_workbench_read_without_its_own_upload
   FAILED tests/test_formal_structured_edits.py::test_new_tasks_share_only_the_exact_shipped_sample_inventory
   ```

   But running those two files locally failed five tests, four in `test_codecad_chat_inventory.py` and the one in `test_formal_structured_edits.py`. Why the shard reported two and the local run five was not found.

6. Both files depended on the old rule:

   | File | Dependence |
   | --- | --- |
   | `test_codecad_chat_inventory.py` | its fixture STEP is the built-in sample's own bytes, read as a private upload; the `stack` fixture already emptied `STRUCTURE_TEMPLATES` for that reason, and now `PRIVATE_SAMPLES` made the file shared again |
   | `test_formal_structured_edits.py` | asserted the old rule outright: a sample served only by the task API is parsed once per task (`assert seen == [private.digest, private.digest]`) |

7. The test fix took a wrong turn. Appending a newline to the fixture bytes (`_STEP + b"\n"`) would have made the file private again, but it failed with `StructuredCodeCadUnavailable` and was reverted.

8. The test fix was commit `8ecce3680`, and this time the whole backend suite ran before the push:

   ```bash
   .venv/bin/python -m pytest -n auto -p no:cacheprovider -q
   ```

   It gave `9974 passed, 269 skipped, 1 warning in 843.25s (0:14:03)`, and CI on that head passed.

## Root cause

The rule recognised the sample through a digest copied into a second table (the template registry) and never went through the table that serves the file, and PR #1398 changed the file and updated only the serving table. A digest-keyed rule has no way to fail other than "not found", so the mismatch produced one more cold read per task and nothing else.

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

The last table row changes a rule that a test had pinned on purpose. It's safe because a shared read still starts from the task's own copy of the file, so a task without the file can't obtain the inventory. The PR body says so, and it's mine to accept or reject.

After the merge, on dev, a second and a third task on the short-blade sample answered in 0.04-0.15 s with no `POST /v1/inventory`.

## Lessons and small tricks

Next time I'll test a digest-keyed rule with the identity the entry point hands out, here whatever `bind-sample` gives a new task, and I won't use a value copied from the registry the rule reads. The lesson for agents is [[digest-keyed-rules-go-stale-when-the-file-bytes-change]].

A comment that states a behaviour is a claim someone can check in one line. The reviewer did, and that one line was the whole finding.

I chose tests by file name and missed both files that mattered. One used the sample's bytes as a fixture under another name, and the other pinned the old rule. A search for the sample table and the sample id across `tests/` would have listed them. The lesson for agents is [[pick-pre-push-tests-by-what-reads-the-changed-rule]].

A suggestion-level review finding can be the most important one, and this one decided whether the per-task short-blade reads, 18 of the 65 measured cold reads, went away for new tasks.

## Related
- [[digest-keyed-rules-go-stale-when-the-file-bytes-change]]
- [[pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[test-fixture-must-not-suppress-the-path-under-test]]
- [[config-on-disk-is-not-config-in-effect]]
- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
