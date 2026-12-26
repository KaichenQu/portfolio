---
type: case-design
date: 2026-11-21
tags: [design, frontend, multi-agent, ci, playwright, css, motion]
aliases: [reviewing frontend work done by Codex, open the screenshots before merging, green locally but red on Linux, checking an AI built redesign, vendoring motion kit with hash check]
status: solved
publish: true
---
# Acceptance gates for a UI redesign built by another agent team

I had the whole web interface of kairotrade-desk redone by a team of AI agents. They wrote all the code, and a separate agent session, the controller, wrote the instructions and then handled acceptance, merge and deploy. What came back had 248 before-and-after screenshot pairs, six rounds of its own review and a green local test run behind it, and it still carried five defects anyone could see and two tests that fail on the CI machine.

Other checks caught what the worker's own checks missed. The controller opened the screenshots itself and found the five defects, and the full test suite, run on Linux, turned up the two failures. Everything was fixed before the release, and production serves the new version.

## Method

My request was one sentence: redo the pages after a design site and its motion kit, which has 26 effects and two exploded figures, using only Codex, then merge and deploy without asking. The API, the page addresses, what each feature does, the colours and the type scale all had to stay the same, and pages could not load scripts from any new host.

The controller and the worker each had their own [[worktree|working directory]] of the same repository and talked through files. The worker never merges, the controller does. Some of the checks below ran before a merge and some after it.

![The controller opened the screenshots, had the full suite run on Linux and compared the copied files, which turned up five visible defects and two failing tests.](../../Diagrams/2026-11-21-acceptance-gates-for-a-delegated-ui-redesign.evidence-gates.svg)

| Check | Who ran it | What it looked at | What it caught |
| --- | --- | --- | --- |
| Worker's own checks | Codex | unit tests, type check, full browser suite on macOS, review before each push | 6 rounds of its own findings |
| Pull request check | CI | a short set of browser tests | nothing |
| Forbidden areas | controller | whether the change touched anything the instructions ruled out | nothing |
| Copied kit files | controller | their hashes against the original | nothing, they were equal |
| Screenshots | controller | nine "after" pictures, opened and looked at | 5 defects |
| Push to the integration branch | CI | full browser suite on Linux | 2 failing tests |
| Production | controller | the version, the kit's hashes, the security header, two pages loaded | nothing |

The motion kit was copied into the repository instead of loaded from the design site. Allowing that site's host would have been a one-line change, but then every later release of the kit would run in production without a review. So the copy is compared with the original by hash, once at review and once more in production.

## Result

The worker's report said the redesign was done and reviewed. These are the five defects the controller found in nine screenshots:

| Page | Defect |
| --- | --- |
| Trading desk, dark | the chart toolbar covered the top tick of the price axis |
| Trading desk, dark | the change figure sat about 170 px away from the price |
| Home, light | one index tile had a white ground and three a grey one |
| Plans dialog, light | plan cards had no padding, and the figure pushed the prices down |
| Login, dark | the exploded figure was collapsed by default |

All five passed every automated check, because the tests only assert the geometry rules the worker thought of, and these weren't among them. A second set of instructions listed the files and the five defects and nothing else. A fresh worker fixed them in about 40 minutes, and the controller opened the same pictures again before the merge.

The two failing tests only showed up on a push. The pull request's check was green, but the push to the integration branch, which runs the full suite on Linux, went red. In both tests the test itself was assuming something that isn't true:

- One took any content in the page's root element as proof that React had started. The app writes a placeholder there first, and the motion kit only attaches once React has mounted.
- The other expected a mouse pointer to come back after touch emulation is switched off. It does on macOS, but headless Chromium on Linux then reports no hover and no pointer at all, so the event the test waits for never fires.

The fix changed only that test file and removed no assertion. The first test now waits for the app's own preview helper, and the second switches a setting that fires a real event on every platform.

| Run | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Linux, first push to the integration branch | 1196 | 2 | 3 |
| Linux, after the fix | 1198 | 0 | 3 |
| macOS, local | 1198 | 0 | 3 |

The branch was actually red before any of this, because one test depended on the date. Pinning the date fixed it, and later results were read against that starting point ([[baseline-diff-verification-on-a-red-baseline]]).

## Options

The plan was to deliver in four pull requests. The worker delivered one.

| | Four pull requests | One pull request (accepted) |
| --- | --- | --- |
| Size | near 400 changed lines each, none near 1000 | 5,773 lines added and 392 removed, in 117 files |
| For it | each is small enough to read line by line | shared components and every page using them are checked together, with one screenshot set and one full test run |
| Against it | the shared components keep changing while the pages are built, so the first would be merged before anything proved it right | far past the repository's limit, and nobody read every line |

The single one was accepted, because splitting it after the fact would have meant redoing 248 screenshot pairs and four full test runs to arrive at the same code. Narrower checks stood in for reading it all. One listed changes in the forbidden areas and came back empty. Another listed every changed line in the tests that already existed, so a weakened assertion would show. The largest new modules were read whole, starting with the one that replaces the router's history object. The exception is written on the issue with its reason, and the repository's limit didn't change.

## Wrong turns

The worker didn't start on the newer model. Its rules file named models with version numbers, and the launch used the one written there. 17 minutes in I asked why, and the install's own list turned out to have it. The rules now name only model families, and the exact version is read from that list at launch ([[config-on-disk-is-not-config-in-effect]]).

Switching the model in the running session also rewrote the default for every later session on the machine, so that line was restored by hand. The switch command was also sent with an automatic Enter, which confirmed the first entry in the list, and one turn ran on it.

One acceptance rule was stricter than it needed to be. It said new motion may change only position, size, rotation, opacity and clipping, but two hover effects changed colour. Changing colour doesn't move the layout and existing controls did the same, so the rule was reworded on the issue with the reason and wasn't just ticked as written.

## Lessons

Open a sample of the screenshots yourself before merging delegated visual work. A worker's pass counts only show that its own checks ran, and five visible defects got through all of them ([[review-delegated-visual-work-by-opening-the-screenshots]]).

A test that emulates touch or a pointer isn't done until it has run on the CI platform. This one passed on macOS and failed on headless Linux ([[pointer-media-after-touch-emulation-differs-on-linux-headless]]).

When the pull request and the push run different sets of tests, a release has to wait for the push run. Everything on the pull request was green this time and the push still went red.

When something goes differently from the plan, write it down where the plan lives, with the reason, the same day.

Keep a second round to one short brief with file names and a fixed list of defects. This one took about 40 minutes, while the first round took about four and a half hours from launch to its pull request check.

## References

- The redesign: PR #290, released as `a4938a7b`
- The two platform-dependent tests are in `tests/motion-kit.spec.js`; the second now uses `page.emulateMedia` to switch `prefers-contrast`
- The copied kit: `web/public/kit/0.1.0/`
- The module that replaces the router's history: `web/src/lib/routeMotion.tsx`
- Codex's own model list: `~/.codex/models_cache.json`; the default that the `/model` picker rewrites: `~/.codex/config.toml`

## Related

- [[2026-10-26-self-hosted-ci-on-shared-mac-mini]]
- [[2026-07-10-quiet-desk-redesign-four-parallel-agents]]
- [[parallel-claude-code-sessions-with-git-worktrees]]
- [[reproduce-before-fixing-verify-after]]
- [[CI-CD]] · [[PR]] · [[Playwright]] · [[worktree]]
