---
type: pattern
date: 2026-12-03
tags: [review, multi-agent, process]
aliases: [endless code review rounds, review keeps finding new issues, when to stop reviewing]
---
# Triage review findings, then recheck a closed list

When open review rounds keep producing new findings, I sort the findings once into fix now, follow-up and accepted-with-written-risk, and from then on every review is a closed checklist with a fixed verdict per item. An open review asks "what else is wrong" and always finds something, whereas a closed recheck only asks whether each listed condition now holds, so it can end.

## Trigger scenario

- A change has been through two or more review rounds and each round finds new problems, often in the previous round's fixes.
- Two independent reviewers return long lists (in the source case 28 and 10 findings on one rewrite) and the work has a deadline.
- Nobody can say what "done" means for the review.

## Procedure

1. Merge the lists first. Deduplicate the findings from all reviewers, and put the ones both reviewers raised at the top.
2. Look for one cause behind several findings. In the source case, five findings were the same flaw, a decision taken from an observation older than the event. Fix that once, in one place, instead of five times.
3. Sort everything into three buckets.
   - *Fix now*: bites in ordinary operation (a leaked machine, a killed job, a wrong advert).
   - *Follow-up*: hardening and rare cases (caps on log lines, a thread that fails to start, file permissions). They go to a second PR with one commit per item.
   - *Accept*: the worst case is cheap and recoverable. Write each one into the PR's risk section with that worst case, so the acceptance is a decision on record.
4. Write down the bar for acceptance in one sentence. For example: any remaining problem costs at most one job that a person re-runs, and one command returns all new work to the fallback.
5. Recheck as a closed list. Give the reviewers the "fix now" items only, and ask for `holds`, `does not hold` or `regression` on each, with the code sequence that shows it. Ask also whether each new test fails on the commit before the fix.
6. Then decide on the residuals. A residual that is equivalent to a case the design already tolerates is accepted and written down, and anything else goes back to step 5.

## Underlying mechanism

Review effort grows with the surface the reviewer is allowed to search. An open brief makes every round a new search of the whole change, so rewritten code yields new findings indefinitely. A closed list fixes the surface, and the triage makes the residual risk explicit instead of leaving the next round to rediscover it.

## Caveats and counterexamples

Triage doesn't replace a redesign. If the open rounds keep finding races in one mechanism, the mechanism itself may be wrong, and in the source case the rescue logic was deleted before any of this applied ([[look-up-prior-art-before-designing-job-recovery]]).

A closed recheck still finds things. In the source case it found six points, one of them hidden by a test fixture ([[test-fixture-must-not-suppress-the-path-under-test]]), so expect one more short round.

And accepting is only honest when the worst case was actually measured or reasoned through, and the PR says so.

## Source cases

- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]: 28 + 10 findings on a rewritten CI service; 12 fixed in the PR, 10 moved to a follow-up PR, 9 accepted; the closed recheck found six points, the next one a single accepted residual.
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]: one bounded second round naming the files to reopen.
- [[2026-10-24-plaid-item-removal-retry-after-verification]]: each review round finding a flaw in the last fix.
