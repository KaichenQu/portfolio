---
type: case-debug
date: 2026-10-16
tags: [debug, frontend, backend, protocol, cad, regression]
aliases: [requested column blank, null requested value, deviation check skipped, duplicate requirement sentence]
status: solved
publish: true
---
# Requested values empty after a pair translation

In a tool that edits CAD models, one run was asked to move two weld marks by 1 mm each in the same direction. It succeeded and all four measured changes were right, but the result page showed every requested value as empty. That matters because the tool checks its own work by comparing each measured change with the value that was asked for, and with no requested value it skipped the comparison.

The cause was a sentence written twice. The app turned the two moves into two identical requirement sentences, and the CAD engine accepts exactly one match, so it left the requested value blank. The fix merges moves along the same axis, in the same direction and by the same distance into one sentence. In the run after the fix all four requested values came back, each with a deviation of 0.

## Symptom

This turned up while the app was being accepted against the real engine and the real planning model, on a local setup. The request had two rows, one per weld mark, each asking for +1 mm along Y.

| What the page showed | Value |
| --- | --- |
| Run | succeeded, 113.24 s |
| Assembly re-check | passed |
| Four measured changes | all +1 mm |
| Requested values | all empty |

The interface checks passed, and the acceptance report logged the empty values as a break in the request format the app and the engine share.

There is one earlier sighting. On 10/14 a review of replayed edits had a case with a group target whose requested column was also empty. The records don't say whether it had the same cause. They also give only the cause and the fix of this one, and none of the steps between.

## Cause

![The +1 mm requirement was written twice, so the requested value came out empty and the deviation check was skipped, even though all four measured changes were right.](../../Diagrams/2026-10-16-requested-values-empty-after-pair-translation.data-flow.svg)

1. The app writes each run as text, and it wrote the requirement sentence once per move, so the request held the same sentence twice.
2. The engine reads the requested value from the matching sentence, and it accepts only one match.
3. It found two, so it set the requested value to null.
4. The independent check compares each measured change with its requested value. It had nothing to compare, so it was skipped and reported neither a pass nor a failure.

## Fix

The fix merges the repeated sentence and leaves the other kinds of request as they were.

| Moves in the request | Text after the fix |
| --- | --- |
| Same axis, same direction, same distance | merged into one sentence |
| Mixed vectors | unchanged |
| Several actions in a row on the same part | unchanged |

The verification run took 116.99 s and all four requested values were back:

| Measurement | Requested value (mm) |
| --- | --- |
| Weld mark 1, lower edge | -13.999984664000014 |
| Weld mark 1, upper edge | -8.999984664199985 |
| Weld mark 2, lower edge | 11.0000153358 |
| Weld mark 2, upper edge | 16.0000153358 |

None of the 43 existing replay expectations had to change, and the 153 tests in the files involved passed.

## Open items

Restoring an old saved draft goes through a different path, which may lose the identity of a part and the dimension changes. It's a medium risk, and it was kept out of this fix because recovery goes beyond how the text is written.

Requests with mixed vectors, and others like them, still can't be re-measured independently by the current engine. The engine is frozen until 2026-10-31, and how to accept these gets decided after that.

## Lessons

Treat a missing expected value as a failed check. A skipped check looks just like a pass, and here correct measurements next to empty requested values meant the check hadn't run.

If the reading side accepts only one matching sentence, the writing side has to make sure it writes only one. A parser like that can't read a value from two identical sentences.

Change only the case that went wrong. Merging only moves with the same axis, direction and distance is what left all 43 replay expectations unchanged.

In acceptance, look at the requested column as well as the measured one. A run that "succeeded" with empty requested values carried no independent check of its geometry.

## References

- The fix: PR ▒▒▒▒, 「合并同向成对平移要求以恢复独立复测」
- The empty field: `requested`, in the B1 request format
- Where the earlier sighting pointed: `requested_translation` in `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`
- Edges in the measurement table: `ymin` and `ymax` of each weld mark

## Related

- [[2026-10-15-structure-run-parallelism-capacity]]
- [[reproduce-before-fixing-verify-after]]
- [[regression]] · [[PR]]
