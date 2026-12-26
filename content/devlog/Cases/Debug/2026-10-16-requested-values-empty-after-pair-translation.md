---
type: case-debug
date: 2026-10-16
tags: [debug, frontend, backend, protocol, cad, regression]
aliases: [requested column blank, null requested value, deviation check skipped, duplicate requirement sentence]
status: solved
publish: true
---
# Requested values empty after a pair translation

A run that moved two weld marks by +Y 1 mm succeeded, but its result screen showed every requested value as empty. The reason was that the B1 request format repeated the requirement sentence for each of the two translations, and ▒▒▒▒▒▒▒▒ accepts exactly one matching sentence, so `requested` became null and the independent deviation assertion was skipped.

The run still looked correct, with all four Y measurements at +1 mm, but the check that would have caught a wrong measurement never ran. [[PR]] ▒▒▒▒ fixed it by merging translations on the same axis, in the same direction and by the same distance into one requirement sentence.

## Observed symptoms

This turned up during local integration acceptance of the structure workbench, which is the app's UI around the ▒▒▒▒▒▒▒▒ engine.

| Item | Value |
| --- | --- |
| Release | `▒▒▒▒▒▒▒▒▒▒▒▒` |
| ▒▒▒▒▒▒▒▒ | `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` |
| Planner | real Qwen3.8-27B |
| Settings | generated edits off, concurrency 1 |
| Request | two rows in the modification definition (修改定义), each +Y 1 mm |
| Run | succeeded, 113.24 s |
| Result screen | modification result first, assembly re-check passed |
| Measurements | four weld-mark Y measurements, all +1 mm |
| Requested values | all empty |

The modification definition is the workbench's structured form for an edit, with one row per part and action. The UI side passed, since missing actions blocked submit and undo and redo restored the same request. The acceptance report logged the empty requested values as P1 and called it a protocol regression, meaning the request contract between the workbench and ▒▒▒▒▒▒▒▒ had broken.

## Investigation timeline

The source brief records the cause and the fix but none of the steps between. There is one earlier sighting on record, though. In the 10/14 replay review (see ▒▒▒▒▒▒▒▒), candidate 8, a group target, also had an empty requested column, and the page said 「多目标请求暂不提取要求值」 (requested values are not yet extracted for multi-target requests). That review listed it as a ▒▒▒▒▒▒▒▒▒▒▒▒ item and pointed at `requested_translation` in `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`. The briefs don't say whether that case had the same cause.

## Root cause

![Serializing the +Y 1 mm requirement twice made requested null and skipped the deviation check even though all four measured changes matched.](../../Diagrams/2026-10-16-requested-values-empty-after-pair-translation.data-flow.svg)

1. The two rows were first serialized in the B1 request format, which is the text a run is submitted with. B1 generated the requirement sentence once per translation, so the request held it twice.
2. ▒▒▒▒▒▒▒▒ takes the requested value from a matching requirement sentence, and it accepts only one match.
3. Here there were two matches, so it set `requested` to null.
4. The independent deviation assertion is supposed to compare each measured change with its requested value, and with no requested value it had nothing to compare, so it was skipped.

That's why the result screen showed correct measurements next to empty requested values. The deviation check never ran, so it reported neither a pass nor a failure.

## Fix

▒▒▒▒ is titled 「合并同向成对平移要求以恢复独立复测」 and merged as `▒▒▒▒▒▒▒▒▒▒▒▒`.

| Case | Request text after ▒▒▒▒ |
| --- | --- |
| single-axis translations, same axis, same direction, same distance | merged into one requirement sentence |
| mixed vectors | original text kept |
| consecutive actions on the same part | original text kept |

None of the 43 original replay expectations had to change.

The verification run `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒` succeeded in 116.99 s, and all four requested values came back, each with deviation 0, unit mm.

| Measurement | Requested after ▒▒▒▒ (mm) |
| --- | --- |
| weld mark 1 ymin | -13.999984664000014 |
| weld mark 1 ymax | -8.999984664199985 |
| weld mark 2 ymin | 11.0000153358 |
| weld mark 2 ymax | 16.0000153358 |

| Check | Result |
| --- | --- |
| Tier 1 | 3 files / 153 tests pass; typecheck, format and diff checks pass |
| Replay expectations | 43 original, 0 modified |
| Pre-review | first round `BLOCKERS=1`, fixed; final `BLOCKERS=0` |
| Screenshots | 4 added for the fix |

## Open items

Recovering an old structured B1 draft falls back to parsing, and that path may lose the `inst` identity and the dimension actions. It's a medium risk, and it was kept out of ▒▒▒▒ because recovery logic goes beyond a serialization fix.

Mixed-vector requests and similar ones still can't be re-measured independently by the current ▒▒▒▒▒▒▒▒. The engine is frozen until 2026-10-31, and how to accept these gets decided after that.

## Lessons and small tricks

Here the correct measurements next to empty requested values meant the check hadn't run, and a skipped assertion looks just like a pass, so I'd treat a missing expected value as a failure of the check and wouldn't read it as nothing to report.

When one side accepts exactly one match, the other side has to emit exactly one, because to a parser that requires a unique match two identical sentences make the value unreadable. I'd also keep a serializer fix as narrow as the bug, and here merging only same-axis, same-direction, same-distance translations left the 43 original replay expectations unchanged.

In acceptance I'd check the requested column too and wouldn't stop at the measured one, since a run that "succeeded" with empty requested values carried no independent check of its geometry.

## Related

- [[2026-10-15-structure-run-parallelism-capacity]]
- [[reproduce-before-fixing-verify-after]]
- [[regression]] · [[PR]]
