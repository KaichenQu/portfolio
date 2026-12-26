---
type: case-debug
date: 2026-12-20
tags: [debug, backend, cache, python, pytest, review]
aliases: [cache never hits, hardcoded file hash stale, every task parses again, silent cache miss]
status: solved
publish: true
---
# Shared inventory skips new tasks after the sample's bytes changed

Every new task that starts from the built-in short-blade sample has to parse the same CAD file to list its parts. A change was meant to let all tasks share one parsed list, so that a new task wouldn't wait for its own parse. But for the file every new task gets, the sharing rule answered "private to this task". Nothing reported an error, because a cache miss looks the same as a first read.

The rule recognised the sample by its SHA-256 digest, a fingerprint of the file's bytes, and the fingerprint it knew was out of date. Another change had altered the file three days earlier and updated a different table. A review before the push caught it, and the fix was to accept the current and earlier bytes of every built-in sample. That fix then turned tests red in two files I hadn't run locally.

## Symptom

Nothing failed. The only sign was that these numbers didn't match:

| Item | Digest (SHA-256) | Size (bytes) |
| --- | --- | --- |
| The sample as the rule knew it | `a84118b98c21...` | 1,543,742 |
| The sample as new tasks get it | `4721be0c6cbd...` | 1,543,158 |

The development log of 12/14-12/19 shows what was at stake. Of 128 reads by the workbench, 65 were cold, meaning nothing was cached yet, and 18 of those were this same sample parsed once per task, at a median of 9.82 s each.

## Cause

This was the rule. Returning `None` means the list is shared:

```python
def inventory_scope(task_id: str, digest: str, size_bytes: int) -> str | None:
    shipped = any(
        (sample.digest, sample.size_bytes) == (digest, size_bytes)
        for sample in SHIPPED_SAMPLES.values()
    )
    is_template = any(template.step_sha256 == digest for template in STRUCTURE_TEMPLATES.values())
    return None if shipped or is_template else task_id
```

It looks in two tables. The file that new tasks get comes from a third one, which the rule never read. For the short-blade sample it relied on the template table, which holds a copy of the sample's digest.

That copy was already stale. Three days earlier, a cleanup of the assembly names inside the sample had changed the file's bytes. It updated the table that serves the file and left the template table alone, since nothing links the two. A rule that looks things up by digest has no way to fail other than "not found", so all the mismatch produced was one more cold read per task.

A comment in the code said the short-blade sample was shared, and the tests that came with the rule never checked the digest a new task really gets. The reviewer did check. They followed both ways a new task receives the sample, compared the digest against the rule's list, and got `False`.

## Fix

The table that serves the sample now sits next to the rule, and the rule accepts the current and the earlier bytes of every built-in sample:

```python
built_in = any(
    (digest, size_bytes) in ((sample.digest, sample.size_bytes), *sample.earlier)
    for sample in (*SHIPPED_SAMPLES.values(), *PRIVATE_SAMPLES.values())
)
```

After the merge, a second and a third task on the sample answered in 0.04-0.15 s on the development server, without parsing the file again.

## Tests that turned red

Before pushing I ran the five test files I judged related, and 170 tests passed. CI then failed on two tests in two other files. Both depended on the old rule:

- One used the sample's own bytes as its test file and treated them as a private upload. Under the new rule that file counts as shared.
- The other stated the old rule outright, that this sample is parsed once per task.

The first now empties the sample table during the test. An attempt to make its file private again by adding a newline to the bytes failed and was reverted. The second now asserts the new behaviour, which changes a rule that a test had pinned on purpose. That's safe because a shared read still starts from the task's own copy of the file, so a task without the file can't get the list. The change says so in its description, and it's mine to accept or reject.

This time the whole backend suite ran before the push, 9974 passed, and CI passed as well. One thing wasn't explained: CI had reported two failures, and the same two files failed five tests locally.

## Lessons

Test a rule that matches by digest with the file the entry point really hands out. Here that's whatever file a new task is given, and not a value copied from the table the rule reads.

A comment that states a behaviour is a claim someone can check. The reviewer checked this one with one line, and that is how the problem was found.

Pick the tests to run by what reads the changed data, and not by file name. I chose by name and missed both files that mattered, when a search of the tests for the sample's table and its id would have listed them.

A finding marked as a suggestion can still be the most important one. The review reported no blockers and this one suggestion, and it decided whether the repeated parses, 18 of the 65 cold reads, went away for new tasks.

## References

- The sharing change: PR #1465. The change that altered the sample's bytes: PR #1398
- The rule: `inventory_scope` in `structure_samples.py`, with the sample table `PRIVATE_SAMPLES` moved in beside it
- The new test: `test_the_short_blade_sample_new_tasks_bind_is_shared_in_its_current_and_earlier_bytes`
- The two test files missed locally: `tests/test_codecad_chat_inventory.py` and `tests/test_formal_structured_edits.py`
- Finding the change that introduced a digest: `git log -S"4721be0c"`

## Related

- [[digest-keyed-rules-go-stale-when-the-file-bytes-change]]
- [[pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[test-fixture-must-not-suppress-the-path-under-test]]
- [[config-on-disk-is-not-config-in-effect]]
- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[PR]] · [[CI-CD|CI]]
