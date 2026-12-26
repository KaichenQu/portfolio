---
type: agent-lesson
date: 2026-12-03
tags: [testing, concurrency, review]
aliases: [test passes but bug remains, mock skips the buggy code, shared setup disables the check]
---
# A test fixture must not switch off the path the test is about

**Mistake**: a review of a CI slot service found a race: a late template rebuild check about a template that had just been replaced could start a second build. The fix round added a test and it passed, but the shared template fixture suppressed the periodic rebuild check, the very path the race lived in, so the fix was incomplete. In the same round, the test for "an empty `orbctl list` is not an empty inventory" injected parsed events and never ran the list parsing where the bug was. A bounded re-review that read the fixtures found both.

**Root cause**: fixtures are written to keep unrelated background work quiet. When the change under test lives in that background work, the fixture removes the bug together with the noise, and the test proves nothing.

**Rule going forward**:
- For a race or parsing fix, check what the fixture disables and stubs, and make sure the path the fix touches actually runs in the test: re-enable the suppressed check, or drive the real parser with the raw tool output (exit 0 and empty stdout, non-JSON).
- Run each new test against the commit before the fix. It must fail there; one that passes is either testing something that was already true or not reaching the fix.
- When reviewing, read the fixtures a test uses as carefully as the assertions.

**Source**: [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]
