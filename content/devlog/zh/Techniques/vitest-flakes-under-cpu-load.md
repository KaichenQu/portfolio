---
type: pattern
date: 2026-12-21
tags: [testing, vitest, frontend, debug, ci]
aliases: [机器一忙测试就挂, 前端测试偶发失败, 钩子超时, 本地忙时随机红]
---
# Vitest 在 CPU 负载下的闪失

前端测试在空闲的机器上全过，机器一忙就失败，看着还像是 Vitest 自己坏了。这类失败大多出在两个地方，两个都是测试本身的 bug，只是有负载才露出来。

第一个是测试的准备钩子里临时去加载组件，机器忙的时候加载太慢，超过了钩子的时限。解决办法是让 import 提前，在 Vitest 收集测试文件的阶段就做完。那个阶段没有钩子时限，等钩子跑的时候组件已经加载好了。第二个是测试伪造了浏览器的 `window`，却没有伪造网络请求，真实请求发了出去，等响应回来，测试环境已经拆了。

## 适用场景

只有别的测试在跑、在构建或者开着浏览器的时候，测试集或 pre-push 检查才失败，而且两次运行之间，失败会换地方或者消失。日志里常见的是这些：

```
Error: Hook timed out in 15000ms
Vitest caught 1 unhandled error during the test run
window is not defined
OPTIONS http://127.0.0.1:8000/... 400
```

那条没人接住的错误，出现在所有测试都通过的文件里。最后一行是发往本机真实端口的请求。

## 原理

加载慢，是因为这段时间算在钩子的时限里。Vitest 取每个模块都要经过 Vite dev server，得排在其他所有 worker 的请求后面。这篇笔记背后的案例里，那个组件带进来 451 个模块，空闲时约 1.1 秒，开着 18 或 36 个空转循环时要 0.5 到 14.7 秒，看有多少 worker 在抢，15 秒的预算就这么用完了。收集测试文件的阶段没有钩子时限，import 放到那里以后，钩子里全部命中缓存，耗时 0 ms。

请求回来得晚，是跟环境拆除抢时间。组件挂载时发出真实请求，本地服务器又应了它。响应要是在伪造的对象撤掉以后才到，处理函数去读 `window`，可它已经不在了，这个错误就把测试全过的一次运行判成失败。机器越忙响应越晚，每个测试结束时还没回来的请求也就越多，这里 35 个里约有 22 个。

## 做法

1. 先用空转循环复现，这样「偶尔失败」就变得可以调。多核 Mac 上开 18 或 36 个就够：

   ```bash
   pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
   ```

   再在同样的负载下单独跑失败的文件来确认，6 次里失败 1 次就够用了。

2. 给可疑的那一段计时，别靠猜：

   ```ts
   const t0 = performance.now();
   await EngineeringResultPanel.preload();
   console.error(`PRELOAD_MS ${poolId} ${file} ${performance.now() - t0}`);
   ```

3. 数一下这一段加载了多少模块，再跟不失败的同类文件比。这里正常的文件只新加载 8 个，失败的是 451 个，看到这个差距就知道是哪个机制了。模块数从 Vitest 自己的模块表里取：

   ```ts
   const before = new Set((globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap.keys());
   // ... run the phase ...
   const after = (globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap;
   const added = [...after.keys()].filter((id: string) => !before.has(id));
   ```

4. 碰到没人接住的错误，就在每个测试结束时数还有多少请求没回来。撤掉伪造对象时还挂着的，就可能在环境没了以后抛错。

## 注意事项

调大钩子的时限不算修复，它只是把排队藏起来，机器一忙测试照样慢。限制 worker 数也只是把窗口收窄，决定结果的还是外面的负载。

在产品代码里先判断有没有 `window`，等于在错误的文件里治测试的 bug，因为 app 里永远有它。

加载虽慢但余量够的，放着不动就行。正常文件那 8 个模块，有负载时最慢到过 2.9 秒，预算是 15 秒，它正好能证明这个机制，算不上第二个 bug。

本地检查通过，不代表该跑的测试都挑到了。按 import 关系挑测试，永远挑不到从磁盘读源文件的那种。那是另一类失败，CI 能抓到，加负载试不出来。

## 参考

- 钩子时限的设置：`hookTimeout`
- 撤掉伪造对象：`vi.unstubAllGlobals()`
- 按 import 关系挑测试：`vp test related`

## 相关

- [[zh/Cases/Debug/2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests|2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]
- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]：竞态问题用的是同一个思路，改环境把窗口撑大
