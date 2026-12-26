---
type: case-design
date: 2026-12-25
tags: [design, writing, multi-agent, verification]
aliases: [rewrite notes plain, notes too hard to read, plain telling rule, fact check rewritten notes, blind reader test]
status: solved
publish: true
---
# Rewriting seventy notes so a newcomer can follow them

I keep this notebook as about 70 case and technique notes, in English and Chinese, and publish it to my blog. On 2026-12-25 I opened one there and couldn't follow my own work, because the sentences were packed with PR references, file counts, diff statistics and paths. The agent working on the blog first took my complaint to be about length and cut a sample note to a third, but that version still had 31 bits of code formatting in its prose. What mattered was whether a reader who wasn't there could follow, and a shorter note didn't settle that.

So one sample was rebuilt in both languages, I approved it, the way of writing went into the notebook's rules, and nine agents rebuilt the other notes in parallel. Three readers who knew nothing of the work each found the new openings easier in 17 of 18 sampled notes, with a tie on the other. Keeping the facts took more than a script, since readers comparing old and new still found 88 places where the meaning had moved, and the Chinese needed a second pass of its own.

## Method

The sample opens with two paragraphs that give the problem, what was done and the result in plain words. No identifier, PR number, path, diff statistic or agent name sits inside a sentence, the numbers that matter are in a table, and whatever was moved out is listed under References at the end. The agent showed me a few paragraphs before and after, and I told it to go on.

Before the batch, the agent wrote this down as 11 rules in the notebook's conventions, under the name Plain telling, and changed the two case templates and the note-writing command so that new notes follow it too. There were 69 other case and technique notes. 8 short technique notes already read plainly and were left alone, and 61 were rebuilt in both editions. The nine writers worked on separate sets of files from one brief, in one working copy, and nothing was committed until all of it had been checked.

The facts were checked in three layers, because each catches what the others can't:

1. A script compared each rewritten file with the committed one on the things that carry facts: numbers, inline code, links, fenced blocks, table rows and headings. Cuts were expected in the rebuild, so there the thing to look for was anything new. It can't see meaning.
2. Readers who hadn't written the notes compared old and new sentence by sentence for a claim the old text didn't support, a dropped hedge, a step credited to someone else or a lost limit.
3. Three blind readers each read the openings of 18 sampled notes, old and new in random order, and said which they could follow.

Nine checkers in the second layer found 88 problems and left 31 notes clean. A typical one was "all passed" where the old note had listed the runs, or a wrong count, or a lost limit. Each batch's writer fixed all of theirs and disputed none.

## Result

| Measure | Before | After |
| --- | --- | --- |
| Inline code spans in prose, English | 2,487 | 74 |
| Inline code spans in prose, Chinese | 2,476 | 75 |
| Words, English | 87,776 | 66,366 |
| Characters, Chinese | 336,103 | 198,029 |
| Sections | 482 | 429 |

| Blind reader | Language | New easier | Tie | Old easier |
| --- | --- | --- | --- | --- |
| 1 | Chinese | 17 | 1 | 0 |
| 2 | English | 17 | 1 | 0 |
| 3 (a different model) | Chinese | 17 | 1 | 0 |

The third reader ran on a different, larger model than the other two. It agreed on the comparison but also quoted 29 sentences in the new Chinese that read as translated English, as clipped jargon only an insider follows, or as a slogan. The two readers on the writers' own model had flagged none.

So six more writers went through all 70 Chinese notes for the Chinese alone and reworded 1,669 sentences without changing a number, code span, link or heading. Six independent readers then compared every changed sentence with the committed Chinese. 44 notes were clean and the other 26 had 36 problems, mostly a claim whose strength had moved (an observation turned into a rule, "still exact" turned into "identical") or a sentence that was still stiff. All 36 were fixed. A last blind reader then compared the Chinese openings from before and after this pass. It found the reworded one more natural in all 18, and the sentences it marked as stiff fell from 159 to 30. Those 30 were reworded too.

The script had one side effect. It compares table rows exactly, so the writers at first left stiff wording inside cells alone. The lead agent then allowed wording-only edits to named cells, and 10 cells in 9 notes changed with their values untouched. The script's 9 remaining failures are exactly those rows.

Two numbers in old notes don't add up, and they were left as they were and reported to me. One note says 30 tries of 15 seconds is about 10 minutes when it's 7.5, and another note's download log disagrees with its stated cause. A rewrite that quietly corrects facts can't be checked against the original. Each of the two rounds is one commit, so one revert brings the previous text back.

## Options

| Option | Why it was passed over |
| --- | --- |
| Shorten every note | Tried on the sample, and the short version still carried the identifiers that made it hard to follow |
| One writer rewriting note by note | About 140 files, while the parallel batch finished in about an hour after my go-ahead that evening |
| Check with the script alone | It would have passed the 88 and the 36 meaning changes |
| Rewrite everything right after the first complaint | The first reading of the complaint was wrong, so about 140 files would have been rewritten the wrong way |

## Lessons

Try the reading of a complaint on one sample before applying it to everything. "Far too much text" sounded like length, and the cut version showed that it wasn't the whole problem.

A check for facts needs a reader as well as a script. The script holds the numbers and links still, but a dropped hedge passes it, and that's where the 88 and the 36 were.

Don't let the writers' own model be the only judge of the writing. Two readers on it flagged nothing, and a different one quoted 29 sentences that led to another full pass over the Chinese.

Measure both sides several times before calling something a regression. The same day, while reviewing a change to the blog's article page, the lead agent ran the tests once on the branch and once on the main branch, saw one first-render test take 7.3 s against 2.2 s, and wrote that the change made the renderer three times slower. A builder agent then ran six alternating pairs on the same machine and the two sides were equal, between 2.2 and 3.9 s. The two slow tests also time out at their 5 s limit on the main branch when the machine is busy, because the first render loads the syntax highlighter once, and several agents' test suites were running at the time. No code changed, and the wrong claim cost a round of investigation.

## References

- Notebook commits in `KaichenQu/devlog`: the sample `9e83d76`, the rule and templates `a996d5f`, the rebuild `cf8a608` (126 files), the Chinese pass `819e407` (75 files, 909 lines changed)
- The rule: `_meta/conventions.md` § Plain telling
- The check script lived in the session's scratch folder and isn't in the repository
- The blog change with the wrong timing claim: `KaichenQu/portfolio#39`

## Related

- [[2026-12-25-blog-redesign-built-by-three-agents-on-one-contract]]
- [[measure-alternating-pairs-before-calling-a-regression]]
- [[vitest-flakes-under-cpu-load]]
- [[regression]]
