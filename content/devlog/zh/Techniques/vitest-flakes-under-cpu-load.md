---
type: pattern
date: 2026-12-21
tags: [testing, vitest, frontend, debug, ci]
aliases: [机器一忙测试就挂, 前端测试偶发失败, 钩子超时, 本地忙时随机红]
---
# Vitest 在 CPU 负载下的闪失

前端测试在空闲的机器上全过，机器一忙就失败，看着还像是 Vitest 自己坏了。这类失败大多有两个原因，都是测试本身的 bug，只是机器忙的时候才会露出来。

第一个原因是，组件要等到测试的准备钩子运行时才加载，机器忙的时候加载太慢，超过了钩子的时限。解决办法是把 import 提前，在 Vitest 收集测试文件的阶段就做完，因为那个阶段没有钩子时限，等钩子跑的时候组件已经加载好了。第二个原因是，测试伪造了浏览器的 `window`，却没有伪造网络请求，所以真实请求发了出去，等响应回来，测试环境已经拆掉了。

## 适用场景

只有别的测试在跑、在构建或者开着浏览器的时候，整套测试或 pre-push 检查才会失败，而且再跑一次，失败的可能换成了别的测试，也可能就不失败了。日志里常见的是这些：

```
Error: Hook timed out in 15000ms
Vitest caught 1 unhandled error during the test run
window is not defined
OPTIONS http://127.0.0.1:8000/... 400
```

日志里那个没有捕获的错误，出现在所有测试都通过的文件里。最后一行是发往本机真实端口的请求。

## 原理

先说加载慢。加载组件的时间算在钩子的时限里，而 Vitest 取每个模块都要经过 Vite dev server，得排在其他所有 worker 的请求后面。在这篇笔记依据的案例里，那个组件会带进来 451 个模块，机器空闲的时候加载要约 1.1 秒，开着 18 或 36 个空转循环的时候要 0.5 到 14.7 秒，具体看有多少 worker 在抢，所以钩子的 15 秒时限就不够用了。收集测试文件的阶段没有钩子时限，import 放到那里以后，钩子要用的模块都已经在缓存里了，耗时 0 ms。

再说请求回来得晚。组件挂载的时候发出真实请求，本地服务器也真的回了响应，这时候就看响应和拆环境哪个在前。如果响应在伪造的对象撤掉以后才到，处理函数去读 `window` 就会报错，因为它已经不在了，结果测试明明全都通过了，这次运行还是算失败。机器越忙，响应就越晚，每个测试结束的时候还没回来的请求也就越多，这个案例里 35 个请求有约 22 个是这样。

## 做法

1. 先用空转循环让机器忙起来，把问题复现出来，这样就不用等它碰巧失败，负载多大可以自己调。多核 Mac 上开 18 或 36 个就够：

   ```bash
   pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
   ```

   再在同样的负载下单独跑失败的文件来确认，6 次里能失败 1 次，就可以接着往下查了。

2. 给可疑的那一段计时，别靠猜：

   ```ts
   const t0 = performance.now();
   await EngineeringResultPanel.preload();
   console.error(`PRELOAD_MS ${poolId} ${file} ${performance.now() - t0}`);
   ```

3. 数一下这一段加载了多少模块，再跟不失败的同类文件比。这里正常的文件只新加载 8 个，失败的是 451 个，看到这个差距，就知道问题出在加载组件太慢上。模块数从 Vitest 自己的模块表里取：

   ```ts
   const before = new Set((globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap.keys());
   // ... run the phase ...
   const after = (globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap;
   const added = [...after.keys()].filter((id: string) => !before.has(id));
   ```

4. 碰到没有捕获的错误，就在每个测试结束的时候，数一下还有多少请求没回来。撤掉伪造对象的时候还没回来的请求，就可能在环境拆掉以后抛错。

## 注意事项

调大钩子的时限不算修好，排队的问题还在，只是看不出来了，机器一忙，测试照样慢。限制 worker 数也只能让失败少一些，因为会不会失败，还是要看机器上别的程序有多忙。

也不要在产品代码里先判断有没有 `window`，因为 app 里永远有它，这是测试的 bug，应该在测试里改。

有的加载虽然慢，但是离时限还远，放着不动就行。前面说的正常文件要加载 8 个模块，有负载的时候最慢到过 2.9 秒，而时限是 15 秒。这说明机器忙的时候加载确实会变慢，但算不上第二个 bug。

本地检查通过，不代表该跑的测试都挑到了。按 import 关系挑测试，永远挑不到直接从磁盘读源文件的那种测试。这样漏掉的失败是另一类，CI 能抓到，但是加负载试不出来。

## 参考

- 钩子时限的设置：`hookTimeout`
- 撤掉伪造对象：`vi.unstubAllGlobals()`
- 按 import 关系挑测试：`vp test related`

## 相关

- [[zh/Cases/Debug/2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests|2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]
- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]：竞态问题用的是同一个思路，改环境把窗口撑大
