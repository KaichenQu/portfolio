---
type: pattern
date: 2026-12-21
tags: [testing, vitest, frontend, debug, ci]
aliases: [tests fail only when machine busy, random hook timeout, pre-push gate flaky frontend]
---
# Vitest flakes under CPU load

A frontend test suite passes on an idle machine and fails when the machine is busy, and the failure looks as if Vitest itself is broken. Two mechanisms cover most of these cases, and both are bugs in the tests that only show under load.

In the first, a setup hook loads a component on demand, and under load that loading takes longer than the hook is allowed. The fix is to have the import happen earlier, while Vitest is still collecting the test files. That stage has no hook timeout, and by the time the hook runs the component is already loaded. In the second, a test fakes the browser's `window` but not its network calls, so a real request goes out and its answer arrives after the test environment is gone.

## When it applies

The suite or a pre-push check fails only while other test runs, builds or browsers are going, and the failure moves or disappears between runs. Typical signs in the log:

```
Error: Hook timed out in 15000ms
Vitest caught 1 unhandled error during the test run
window is not defined
OPTIONS http://127.0.0.1:8000/... 400
```

The unhandled error shows up in a file where every test passed, and the last line is a request to a real local port.

## Mechanism

The slow import counts against the hook's timeout. Vitest fetches each module through the Vite dev server, where it queues behind the fetches of every other worker. In the case behind this note the component pulled in 451 modules. That took about 1.1 s on an idle machine and between 0.5 and 14.7 s with 18 or 36 busy loops running, depending on how many workers compete, so the 15 s budget ran out. Collecting the test files has no hook timeout, so once the import happens there, the hook finds everything cached and takes 0 ms.

The late request is a race with the teardown. The component sends a real request when it mounts, and a local server answers. If the answer comes after the fakes are removed, the handler reads `window`, which no longer exists, and that error fails a run in which every test passed. Under load the answers come later, so more requests are still open when each test ends, about 22 of 35 here.

## Procedure

1. Reproduce it with busy loops, which turns "sometimes fails" into something you can set. On a many-core Mac 18 or 36 loops are enough:

   ```bash
   pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
   ```

   Then run the failing file alone at the same load to confirm. One failure in 6 runs is enough to work with.

2. Time the suspect phase and don't guess:

   ```ts
   const t0 = performance.now();
   await EngineeringResultPanel.preload();
   console.error(`PRELOAD_MS ${poolId} ${file} ${performance.now() - t0}`);
   ```

3. Count the modules that phase loads, and compare with a similar test file that doesn't fail. Here the healthy file loaded 8 new modules and the failing one 451, and that difference names the mechanism. Vitest's own module map has the count:

   ```ts
   const before = new Set((globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap.keys());
   // ... run the phase ...
   const after = (globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap;
   const added = [...after.keys()].filter((id: string) => !before.has(id));
   ```

4. For an unhandled error, count the requests still open at the end of each test. Anything still open when the fakes are removed may throw after the environment is gone.

## Pitfalls

Raising the hook timeout isn't a fix. It hides the queue and leaves the test slow on every busy machine. Limiting the number of workers only narrows the window, because load from outside still decides the outcome.

Checking for `window` in the product code treats a test bug in the wrong file, since the app always has it.

A slow import with room to spare can stay. The healthy file's 8 modules once took 2.9 s under load against the 15 s budget, which proves the mechanism and doesn't count as a second bug.

A green local check doesn't mean the right tests were picked. Selecting tests by their imports never picks one that reads source files from disk. That is a separate kind of failure, which CI catches and load doesn't.

## References

- The timeout setting: `hookTimeout`
- Removing the fakes: `vi.unstubAllGlobals()`
- Selecting tests by imports: `vp test related`

## Related

- [[2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]
- [[widen-the-race-window-to-reproduce-a-timing-bug]]: the same idea for race conditions, changing the environment to make the window bigger
