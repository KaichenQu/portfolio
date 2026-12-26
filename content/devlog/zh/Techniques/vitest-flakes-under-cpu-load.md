---
type: pattern
date: 2026-12-21
tags: [testing, vitest, frontend, debug, ci]
aliases: [机器一忙测试就挂, 前端测试偶发失败, 钩子超时, 本地忙时随机红]
---
# Vitest 在 CPU 负载下的闪失

前端测试集在空闲机器上全过、机器一忙就失败，失败的样子还像是 Vitest 本身出了问题：钩子超时、"不该跑"的代码抛出 unhandled rejection（没人接住的 promise 报错）、测试日志里出现真实网络请求。这类失败大多落在两个机制里，两个都是依赖负载的测试 bug，不是 Vitest 的问题。

## 适用场景

测试集或 pre-push 关卡只在机器忙时失败（其他测试在跑、在构建、浏览器开着），失败在两次运行之间漂移或消失。典型样子：

- `beforeAll` 里预取懒加载组件时 `Error: Hook timed out in 15000ms`。
- "Vitest caught 1 unhandled error during the test run"，带 `window is not defined` 之类，而出错的文件里所有测试都过了。
- 测试日志里出现对真实 localhost 端口的请求（`OPTIONS http://127.0.0.1:8000/... 400`）。

## 做法

1. 先用 busy loop 复现。起 N 个 CPU 自旋（空转占满 CPU 的循环），跑失败的那组选择，再杀掉，这样「偶尔失败」就变成了一个可调的旋钮：

   ```bash
   pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
   ```

   多核 Mac 上 18 或 36 个 loop 就够暴露依赖负载的 bug。再把单个失败文件在同一负载下单跑一遍来确认，6 次里失败 1 次就足够拿来迭代了。

2. 给可疑的阶段计时，别靠猜。用 `performance.now()` 包住那个阶段，打到 stderr。对 `beforeAll` 里的预取是这样：

   ```ts
   const t0 = performance.now();
   await EngineeringResultPanel.preload();
   console.error(`PRELOAD_MS ${poolId} ${file} ${performance.now() - t0}`);
   ```

   再用 Vitest 自己的模块表，在这个阶段前后各数一次，看它实际求值了多少模块：

   ```ts
   const before = new Set((globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap.keys());
   // ... run the phase ...
   const after = (globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap;
   const added = [...after.keys()].filter((id: string) => !before.has(id));
   ```

3. 拿不失败的兄弟文件来对比。它用普通 `import` 语句加载同一份代码，预取时只新求值几个模块（这里是 8 对 451），看模块数差多少，就知道是哪个机制了。

4. 遇到 unhandled rejection，就在测试结束时数还有多少活没干完。伪造了 `window` 却没 stub `fetch`（没换成假实现）的测试，会让真实请求在 teardown 之后才落地。在每个测试结束时记录或清点在途请求，`vi.unstubAllGlobals()` 跑完还挂着的，就可能在环境没了之后抛错。

## 原理

负载会从两个互不相干的地方把测试跑挂。

第一条是 `beforeAll` 里的懒加载预取要算进 `hookTimeout`。每个模块请求到了 Vite dev server，都排在其他所有 worker 的请求后面。空闲时 451 个模块约 1.1 秒，而在 18 或 36 个自旋下，同样的取模块要 0.5 到 14.7 秒，看有多少 worker 在竞争，15 秒预算就这么耗尽了。文件收集阶段没有钩子超时，所以把 import 挪到收集阶段，预取就只命中已缓存的模块（0 ms，0 个新模块）。

第二条是没 stub 的真实请求在测试环境拆掉之后才落地。组件 mount 时发出真实 `fetch`，测试伪造了 `window` 却没 stub `fetch`，本地服务器又应了它。响应在 `vi.unstubAllGlobals()` 之后（或最后一个测试之后）才到的话，处理器去读已经不在的 `window`，这个 rejection 就把本来全绿的运行判成失败。有负载时响应到得更晚，每个测试结束时挂着的调用更多（这里 35 个里约 22 个）。

## 注意与反例

调大 `hookTimeout` 只是把排队藏起来，测试在每台有负载的机器上照样慢，这不算修复。限制钩子 worker 数也只是收窄竞态窗口，决定结果的还是钩子外面的负载。在产品代码里加 `typeof window` 守卫，等于在错误的文件里治测试 bug，app 里永远有 `window`。

同一个模式但余量充足的，放着不动就行。8 模块的预取在有负载时到过 2.9 秒（预算是 15 秒），它是用来证明机制的那个兄弟文件，算不上第二个 bug。

另外本地关卡绿了不代表选的测试是全的。按 import 图选择（`vp test related`）永远挑不到从磁盘读源文件的测试，那是另一种失败，CI 能抓到，加负载是试不出来的。

## 来源案例

- [[zh/Cases/Debug/2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests|2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]
- 相关做法：[[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]（竞态条件的同一思路：改环境把窗口撑大）
