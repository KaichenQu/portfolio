---
type: pattern
date: 2026-12-03
tags: [review, multi-agent, process]
---
# Triage review findings, then recheck a closed list

==When open review rounds keep producing new findings, sort the findings once into fix now, follow-up and accepted-with-written-risk, then make every later review a closed checklist with a fixed verdict per item.== An open review asks "what else is wrong" and always finds something. A closed recheck asks whether each listed condition now holds, and it can end.

## Trigger scenario

- A change has been through two or more review rounds and each round finds new problems, often in the previous round's fixes.
- Two independent reviewers return long lists (in the source case 28 and 10 findings on one rewrite) and the work has a deadline.
- Nobody can say what "done" means for the review.

## Procedure

1. **Merge the lists.** Deduplicate the findings from all reviewers. Findings both reviewers raised go to the top.
2. **Look for one cause behind several findings.** In the source case, five findings were the same flaw: a decision taken from an observation older than the event. Fix that once, in one place, instead of five times.
3. **Sort into three buckets.**
   - *Fix now*: bites in ordinary operation (a leaked machine, a killed job, a wrong advert).
   - *Follow-up*: hardening and rare cases (caps on log lines, a thread that fails to start, file permissions). They go to a second PR with one commit per item.
   - *Accept*: the worst case is cheap and recoverable. Write each one into the PR's risk section with that worst case, so the acceptance is a decision on record.
4. **State the bar for acceptance in one sentence.** For example: any remaining problem costs at most one job that a person re-runs, and one command returns all new work to the fallback.
5. **Recheck as a closed list.** Give the reviewers the "fix now" items only. For each: `holds`, `does not hold` or `regression`, with the code sequence that shows it. Ask also whether each new test fails on the commit before the fix.
6. **Decide on residuals.** A residual that is equivalent to a case the design already tolerates is accepted and written down; anything else goes back to step 5.

## Underlying mechanism

Review effort grows with the surface the reviewer is allowed to search. An open brief makes every round a new search of the whole change, so rewritten code yields new findings indefinitely. A closed list fixes the surface. The triage makes the residual risk explicit instead of leaving it to the next round to rediscover.

## Caveats and counterexamples

- Triage does not replace a redesign. If the open rounds keep finding races in one mechanism, the mechanism itself may be wrong; in the source case the rescue logic was deleted before any of this applied ([[look-up-prior-art-before-designing-job-recovery]]).
- A closed recheck still finds things. In the source case it found six points, one hidden by a test fixture ([[test-fixture-must-not-suppress-the-path-under-test]]). Expect one more short round.
- Accepting is only honest when the worst case was actually measured or reasoned through, and the PR says so.

## Source cases

- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]: 28 + 10 findings on a rewritten CI service; 12 fixed in the PR, 10 moved to a follow-up PR, 9 accepted; the closed recheck found six points, the next one a single accepted residual.
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]: one bounded second round naming the files to reopen.
- [[2026-10-24-plaid-item-removal-retry-after-verification]]: each review round finding a flaw in the last fix.
