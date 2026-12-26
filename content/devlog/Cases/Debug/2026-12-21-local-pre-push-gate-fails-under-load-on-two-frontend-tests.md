---
type: case-debug
date: 2026-12-21
tags: [debug, frontend, react, testing, vitest, ci]
aliases: [git push blocked by hook, hook timed out 15000ms, window is not defined, flaky tests on busy machine, unmocked fetch after teardown]
status: solved
publish: true
---
# Local pre-push gate fails under load on two frontend tests

A check that runs before every push blocked two pushes on the day it was merged, and both failures only showed up while the Mac was busy with test runs from several worktrees. In one, a test's setup step timed out at 15 seconds. In the other, all 99 test files passed and the run still failed, on a real HTTP response that arrived after the test environment was gone.

Both turned out to be test bugs that depend on load. The first test loaded 451 modules inside its setup step, and on a busy CPU that work queued behind every other test worker until the time limit ran out. The second faked the browser window without faking network requests, so a real request came back after the test had ended and its handler crashed. The fix only touches tests. The modules now load before the time limit starts counting, and the network call is replaced with a fake.

## Symptom

The check runs linting, contract tests, formatting and the Vitest tests related to the files a push changes. The first push failed twice in a row with this:

```
Error: Hook timed out in 15000ms.
If this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".
Test Files  1 failed | 87 passed (88)
```

On the second push Vitest reported one unhandled error, `window is not defined`, after every file had passed. The log was also full of failed requests to a local address, so the test process had been making real HTTP requests to an API that happened to be listening on that port.

## Investigation

It started with a wrong turn. The first push was retried unchanged and failed the same way. Then the agent tried to push with the check bypassed, and Claude Code's auto-mode classifier denied it. Both failures then went to a subagent to investigate.

The next step was to confirm that load mattered. Neither failure reproduces on an idle Mac, and both do under CPU load. This starts 18 busy loops and then runs the 88 test files the check had picked:

```bash
pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
```

So both bugs were waiting on machine load and had nothing to do with the two branches being pushed.

## Cause

The first bug is a preload in the setup step. The test imports only a lazy wrapper around a results panel, so the setup step has to load the panel and everything it depends on, and that time counts against the 15-second limit. All test workers fetch modules from one Vite server, so under load every fetch queues behind the others. Timing the preload, and comparing it with a sibling test that does the same thing and doesn't fail, showed the difference:

| Test | New modules in the preload | Idle | Under 18 or 36 busy loops |
| --- | --- | --- | --- |
| The one that failed | 451 | 1.1 s | 0.5 / 2.0 / 9.3 / 14.7 s |
| Its sibling | 8 | not recorded | reached 2.9 s |

The sibling already loads the same code through normal imports, so its preload adds almost nothing.

The second bug is a real network request. When the page under test mounts, it asks the API for a short link. The test fakes the browser window but, unlike its sibling tests, not the network, and about 22 of its 35 calls were still pending when the test ended. A response that arrives after the fake window has been removed tries to read it and throws, which fails an otherwise green run. Under load responses arrive later, so more calls are still pending. Run alone under 36 busy loops, the original file failed 1 of 6 runs.

## Fix

For the first bug, one import moves the loading to the phase where Vitest collects test files, which has no such time limit:

```ts
// Loads the panel's module graph during collection, so the preload below only resolves cached modules.
import "./EngineeringResultPanel";
```

The preload drops to 0 ms and 0 new modules.

For the second, the short-link call is replaced with a fake that returns nothing, which is what the app already handles when the lookup is unavailable:

```ts
vi.mock("./fullstack/shortLinkApi", async (original) => ({
  ...(await original<object>()),
  encodeShortBatteryLink: async () => null,
}));
```

Three other options were turned down:

| Option | Why not |
| --- | --- |
| Check in product code that the window exists | the app always has one |
| Limit how many workers the check uses | only narrows the window, since outside load decides it |
| Raise the time limit | hides the queueing and leaves the test slow on every loaded machine |

After the fix the 88 files ran several times under 18 and 36 busy loops and all passed. The second test, run alone under 36 loops, made no real requests and failed 0 of 6 times. The check then passed, and the two blocked branches were pushed through it.

## Lessons

When a gate flakes under load, look for a test bug that depends on load, since the gate itself is fine. Reproduce it with busy loops, measure the suspect phase and fix the test, and never bypass the gate, raise the timeout or add reruns. The way to reproduce and time such failures is written up in [[vitest-flakes-under-cpu-load]].

Compare the failing test with a sibling that doesn't fail. Here 451 new modules against 8 is what named the mechanism.

Picking tests by what imports the changed files never picks a test that reads source files from disk. After the check had passed locally with 107 files and 3293 tests, CI failed on one of the two branches, in a test that scans the whole repo to make sure every status word lives in one file. It imports none of the source files, so it was never selected. Moving the labels into that file fixed it.

The same timing shows how much headroom there is. The sibling's preload reached 2.9 seconds under load, which is the same pattern with plenty of margin, so it was left alone.

## References

- The check: PR #1509, `.vite-hooks/pre-push`, which selects tests with `vp test related`
- The fix: PR #1511
- The branches it had blocked: #1510 and #1505
- First test: `PredictionExecutionViews.test.tsx`, preload in `beforeAll`, limit `hookTimeout`; sibling `NextTaskRuns.test.tsx`
- Second test: `BatteryDemo.preferenceRecovery.test.tsx`, error thrown in `batteryRoutes.ts`
- The repo-wide scan CI failed on: `statusLabels.test.ts`

## Related

- [[vitest-flakes-under-cpu-load]]
- [[root-cause-a-gate-flake-instead-of-bypassing-the-gate]]
- [[pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[widen-the-race-window-to-reproduce-a-timing-bug]]
- [[reproduce-before-fixing-verify-after]]
- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[PR]]
- [[CI-CD|CI]]
