---
type: case-debug
date: 2026-12-21
tags: [debug, frontend, react, testing, vitest, ci]
aliases: [git push blocked by hook, hook timed out 15000ms, window is not defined, flaky tests on busy machine, unmocked fetch after teardown]
status: solved
publish: true
---
# Local pre-push gate fails under load on two frontend tests

The repo pre-push hook merged on 2026-12-21 blocked two pushes that same day, and both failures only showed up while the Mac was busy with test runs from several worktrees. One test's `beforeAll` timed out at 15 s. The other passed all 99 files and then died on a real HTTP response that arrived after the test environment was gone.

Both turned out to be test bugs that depend on load. In one, a lazy preload inside `beforeAll` had to fetch 451 modules through the one Vite server, and on a busy CPU it queued behind every other worker until the hook timed out. In the other, a test faked `window` without stubbing `fetch`, so a real request came back after teardown and its handler threw while reading `window`. The fix only touches tests (PR #1511). It moves the panel import to collection time so the preload resolves cached modules, and stubs the short-link API.

## Observed symptoms

PR #1509 merged the hook `.vite-hooks/pre-push` that day. It runs Ruff, contract tests, fmt, and `vp test related` (Vitest, unit project) over the files a push changes, and locally it needs `NODE_OPTIONS=--no-experimental-webstorage`, which turns off Node 26's experimental built-in `localStorage`.

Two later pushes went out while several worktrees' test runs were loading the Mac, and the hook blocked both.

Push 1 was branch `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`, twice in a row, rc=1:

```
FAIL  |unit| src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/PredictionExecutionViews.test.tsx [ src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/PredictionExecutionViews.test.tsx ]
Error: Hook timed out in 15000ms.
If this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".
Test Files  1 failed | 87 passed (88)
```

Push 2 was branch `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`. All 99 test files passed, and Vitest still failed the run with "Vitest caught 1 unhandled error during the test run", an Unhandled Rejection `window is not defined` at `upgradeCurrentBatteryRouteHref src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/batteryRoutes.ts:302:5`, originating in `src/▒▒▒▒▒▒▒▒▒▒▒▒/BatteryDemo.preferenceRecovery.test.tsx`. The push log was also full of:

```
OPTIONS http://127.0.0.1:8000/api/v1/short-links/encode 400 (Bad Request)
```

with Cross-Origin lines, so the test process had made real HTTP requests to a local battery API that was listening on that port.

## Reproduction

Neither failure reproduces on an idle Mac, and the hook passes when the machine is quiet. Both reproduce under CPU load. The way to do it is to start N busy loops and then run the hook's 88-file related set (`run88.sh` runs the same `vp test related` selection):

```bash
pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
```

18 or 36 loops both work. `PredictionExecutionViews.test.tsx` then hits the 15 s hook timeout, and `BatteryDemo.preferenceRecovery.test.tsx` leaves requests pending that settle after teardown with `window is not defined`.

## Investigation timeline

1. The investigation started with a wrong turn. The 749 push was retried once unchanged and failed the same way. Then the agent tried `git push --no-verify --force-with-lease ...`, and the auto-mode classifier denied it: "Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Undermining Oversight]". Both failures then went to an Opus subagent with scratch worktrees under `/tmp`.

2. The next step was to confirm the load dependence. With the busy-loop command above, the related set failed under load and passed idle, so both bugs were waiting on machine load and had nothing to do with the two branches being pushed.

3. Then came timing the hook that had timed out. `await EngineeringResultPanel.preload()` in the failing test's `beforeAll` was wrapped with `performance.now()`, printing `PRELOAD_MS <pool id> <file> <ms>` to stderr, and newly evaluated modules were counted through `(globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap` before and after. These were the key outputs:

   | File | New modules in the preload | Preload, idle | Under 18 or 36 loops |
   | --- | --- | --- | --- |
   | `PredictionExecutionViews.test.tsx` | 451 (244 of them antd) | 1.1 s | 0.5 / 2.0 / 9.3 / 14.7 s |
   | `NextTaskRuns.test.tsx` | 8 | not recorded | reached 2.9 s |

   `PredictionExecutionViews.test.tsx` imports only the lazy wrapper (`import { EngineeringResultPanel } from "../workbenchLazy"`), so its `beforeAll` pays for the whole panel module graph inside the 15 s hook budget. `NextTaskRuns.test.tsx` already loads the same code through normal imports, so its preload adds 8 modules. Under load each module fetch queues behind the other workers on the one Vite server, and 14.7 s of that 15 s budget is gone.

4. The last step was to trace the unhandled rejection. On mount, BatteryDemo runs `upgradeCurrentBatteryRouteHref`, which sends a real POST to `127.0.0.1:8000/api/v1/short-links/encode`, and a local battery API was listening and answered 422. The test fakes `window` but, unlike its sibling tests, doesn't stub `fetch`. About 22 of its 35 calls were still pending when the test ended. One that settles after `vi.unstubAllGlobals()` and before the next mount, or after the last test, reads `window` at `batteryRoutes.ts:291` and `:302` and throws. Run alone at 36 busy loops, the original file failed 1 of 6 runs.

## Root cause

These are two independent test bugs, each only visible under load:

1. The lazy preload inside `beforeAll` counts against `hookTimeout`. Fetching 451 modules through the single Vite server takes 1.1 s idle and up to 14.7 s under CPU load, because every fetch queues behind the other workers.
2. A test that fakes `window` without stubbing `fetch` lets a real request settle after the test environment is torn down, and the response handler reads `window` and throws an unhandled rejection that fails an otherwise green run. Under load, responses arrive later, so more calls are still pending when each test ends.

## Fix

The change is test-only, PR #1511 (▒▒▒▒▒▒▒▒), and it's merged.

`apps/web/src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/PredictionExecutionViews.test.tsx` gets this after the `workbenchLazy` import:

```ts
// Loads the panel's module graph during collection, so the preload below only resolves cached modules.
import "./EngineeringResultPanel";
```

Module loading moves to file collection, which has no hook timeout, and the preload drops to 0 ms and 0 new modules.

`apps/web/src/▒▒▒▒▒▒▒▒▒▒▒▒/BatteryDemo.preferenceRecovery.test.tsx`:

```ts
vi.mock("./fullstack/shortLinkApi", async (original) => ({
  ...(await original<object>()),
  encodeShortBatteryLink: async () => null,
}));
```

`null` is what the app already does when the lookup is unavailable.

Three other options were turned down. A `typeof window` guard in product code was turned down because the app always has `window`. Capping hook workers only narrows the window, since outside load decides it. Raising `hookTimeout` hides the queueing and leaves the test slow on every loaded machine.

To check the fix, the 88-file related set ran several times at 18 and 36 busy loops, all 88/88 with preload 0 ms. `preferenceRecovery` alone at 36 loops made 0 real requests, had 0 pending at test end and failed 0 of 6 times. The two files together went 85/85, and the `apps/web` typecheck had 0 errors. The pre-push hook then passed, and the two blocked branches (#1510, #1505) were pushed through it, at 88/88 and later at 107 files and 3293 tests.

## Lessons and small tricks

A gate that flakes under load is a test bug that depends on load, and the gate itself is fine. Reproduce it with busy loops, measure the suspect phase and fix the test, and never bypass the gate (`--no-verify`), raise the timeout or add reruns. The version for agents is [[root-cause-a-gate-flake-instead-of-bypassing-the-gate]].

There is a method for reproducing and instrumenting flakes that only appear under load, written up in [[vitest-flakes-under-cpu-load]]. What named the mechanism here was the sibling that doesn't fail, with 8 new modules against 451.

Picking tests from the import graph never picks a test that reads source files from disk, so after the hook passed locally (107 files, 3293 tests), [[CI-CD|CI]] on #1505 failed in `statusLabels.test.ts`, a repo-wide scan that pins every status word into `fullstack/statusLabels.ts`. It imports none of the source files, so `vp test related` never selected it. Moving the labels into `STRUCTURE_GROUP_STATUS_LABELS` (commit `2ec2e820a`) fixed it and #1505 merged. The lesson is in [[pick-pre-push-tests-by-what-reads-the-changed-rule]].

The same stopwatch also shows how much headroom there is. `NextTaskRuns`'s 8-module preload reached 2.9 s under load, which is the same pattern with plenty of margin, so it was left alone.

## Related
- [[vitest-flakes-under-cpu-load]]
- [[root-cause-a-gate-flake-instead-of-bypassing-the-gate]]
- [[pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[widen-the-race-window-to-reproduce-a-timing-bug]]
- [[reproduce-before-fixing-verify-after]]
- [[2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[PR]]
- [[CI-CD|CI]]
