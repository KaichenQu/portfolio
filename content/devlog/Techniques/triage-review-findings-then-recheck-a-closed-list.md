---
type: pattern
date: 2026-12-03
tags: [review, multi-agent, process]
aliases: [endless code review rounds, review keeps finding new issues, when to stop reviewing]
---
# Triage review findings, then recheck a closed list

Some code reviews never end. Each round is asked what else is wrong, and it always finds something, often in the fixes from the round before.

When that happens I sort all the findings once, into what to fix now, what to leave for a follow-up, and what to accept with the risk written down. From then on a review only gets a fixed list and gives a verdict on each item. It asks whether each listed problem is now solved, so it can end.

## Trigger scenario

- A change has been through two or more review rounds and each round finds new problems, often in the previous round's fixes.
- Two independent reviewers return long lists and the work has a deadline. In the source case one rewrite got 28 findings from one and 10 from the other.
- Nobody can say what "done" means for the review.

## Procedure

1. Merge the lists. Remove duplicates, and put the findings both reviewers raised at the top.
2. Look for one cause behind several findings. In the source case five findings were the same flaw, a decision based on an observation older than the event. Fix that once, in one place, instead of five times.
3. Sort everything into three groups, using the table below.
4. Write down in one sentence what is good enough. For example: any remaining problem costs at most one job that a person re-runs, and one command sends all new work back to the fallback.
5. Recheck as a fixed list. Give the reviewers only the "fix now" items and ask whether each one holds, doesn't hold, or broke something that worked, with the code sequence that shows it. Ask too whether each new test fails on the commit before the fix.
6. Decide on what's left. If a remaining problem is equivalent to a case the design already tolerates, accept it and write it down. Anything else goes back to step 5.

| Group | What belongs in it | What happens |
| --- | --- | --- |
| Fix now | problems that bite in ordinary operation, such as a leaked machine, a killed job or a wrong capacity advert | fixed in this change |
| Follow-up | hardening and rare cases, such as caps on log lines, a thread that fails to start or file permissions | a second pull request, one commit per item |
| Accept | problems whose worst case is cheap and recoverable | written into the risk section with its worst case, so the decision is on record |

## Underlying mechanism

A review takes as much effort as the area the reviewer is allowed to search. An open request makes every round search the whole change again, so rewritten code keeps yielding new findings. A fixed list limits the area, and the sorting puts the remaining risk in plain sight instead of leaving the next round to rediscover it.

## Caveats and counterexamples

Sorting findings doesn't replace a redesign. If the open rounds keep finding timing bugs in one mechanism, the mechanism itself may be wrong. In the source case the rescue logic was deleted before any of this applied.

A fixed-list recheck still finds things. In the source case it found six points, one of them hidden by a test fixture, so expect one more short round.

And accepting a risk is only honest when the worst case was actually measured or reasoned through, and the pull request says so.

## Source cases

- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]: 28 + 10 findings on a rewritten CI service. 12 were fixed in the pull request, 10 moved to a follow-up and 9 were accepted. The fixed-list recheck found six points, and the next one left a single accepted one.
- [[2026-11-21-acceptance-gates-for-a-delegated-ui-redesign]]: one bounded second round naming the files to reopen.
- [[2026-10-24-plaid-item-removal-retry-after-verification]]: each review round finding a flaw in the last fix.

## Related

- [[look-up-prior-art-before-designing-job-recovery]]
- [[test-fixture-must-not-suppress-the-path-under-test]]
