---
type: pattern
date: 2026-12-21
tags: [testing, vitest, frontend, debug, ci]
aliases: [tests fail only when machine busy, random hook timeout, pre-push gate flaky frontend]
---
# Vitest flakes under CPU load

A frontend test suite that passes on an idle machine fails under load, usually in a way that looks like Vitest itself is broken: a hook timeout, an unhandled rejection from code that "should" never run, real network calls showing up in the test log. Two mechanisms cover most of these, and both are test bugs with a load dependency rather than Vitest problems.

## Trigger scenario

The suite or a pre-push gate fails only when the machine is busy (other test runs, builds, browsers open), and the failure moves or disappears between runs. Typical shapes:

- `Error: Hook timed out in 15000ms` inside a `beforeAll` that preloads a lazily imported component.
- "Vitest caught 1 unhandled error during the test run" with `window is not defined` or similar, in a file where all tests passed.
- Requests to a real localhost port (`OPTIONS http://127.0.0.1:8000/... 400`) in the test log.

## Procedure

1. First, reproduce it with busy loops. Start N CPU spinners, run the failing selection, kill them, and "sometimes fails" becomes a knob:

   ```bash
   pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
   ```

   18 or 36 loops on a many-core Mac is enough to expose load-dependent bugs. Then run the single failing file alone at the same load to confirm, where 1 of 6 runs failing is enough signal to iterate on.

2. Instrument the suspect phase instead of guessing. Wrap the phase in `performance.now()` and print to stderr. For a preload inside `beforeAll`:

   ```ts
   const t0 = performance.now();
   await EngineeringResultPanel.preload();
   console.error(`PRELOAD_MS ${poolId} ${file} ${performance.now() - t0}`);
   ```

   Count what the phase actually evaluates, before and after, through Vitest's own module map:

   ```ts
   const before = new Set((globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap.keys());
   // ... run the phase ...
   const after = (globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap;
   const added = [...after.keys()].filter((id: string) => !before.has(id));
   ```

3. Compare it with a sibling that doesn't fail. The sibling that imports the same code through normal `import` statements evaluates only a few new modules in its preload (8 versus 451 here), and that difference in module count names the mechanism.

4. For unhandled rejections, count the pending work at test end. A test that fakes `window` but not `fetch` lets real requests settle after teardown. Log or count in-flight requests at the end of each test, because anything still pending when `vi.unstubAllGlobals()` runs may throw after the environment is gone.

## Underlying mechanism

Load breaks a test run in two independent ways.

The first is that a lazy preload inside `beforeAll` counts against `hookTimeout`. Each module fetch through the Vite dev server queues behind every other worker's fetches. Idle, 451 modules take ~1.1 s, but with 18 or 36 spinners the same fetch takes 0.5 to 14.7 s depending on how many workers compete, and the 15 s budget runs out. File collection has no hook timeout, so moving the import to collection time makes the preload resolve already-cached modules (0 ms, 0 new modules).

The second is a real request, never stubbed, that settles after the test environment is torn down. The component fires a real `fetch` on mount, the test fakes `window` but not `fetch`, and a local server answers. When the response arrives after `vi.unstubAllGlobals()` (or after the last test), the handler reads `window`, which no longer exists, and the rejection fails an otherwise green run. Under load, responses arrive later, so more calls are still pending when each test ends (about 22 of 35 here).

## Caveats and counterexamples

Raising `hookTimeout` hides the queueing and leaves the test slow on every loaded machine, so it isn't a fix. Capping hook workers only narrows the race window, because load outside the hook still decides the outcome. And a `typeof window` guard in product code treats a test bug in the wrong file, since the app always has `window`.

The same pattern with headroom is fine to leave alone. An 8-module preload that reached 2.9 s under load (against a 15 s budget) is the sibling that proves the mechanism and doesn't count as a second bug.

A green local gate also doesn't mean the selection is complete. Import-graph selection (`vp test related`) never picks tests that read source files from disk, which is a separate failure mode that CI catches and load doesn't.

## Source cases

- [[2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]
- Related method: [[widen-the-race-window-to-reproduce-a-timing-bug]] (same idea for race conditions: change the environment to make the window bigger)
