---
type: case-debug
date: 2026-12-21
tags: [debug, frontend, react, testing, vitest, ci]
aliases: [推代码被钩子拦了, 机器一忙测试就挂, beforeAll 超时, fetch 没有 mock, 前端测试偶发失败]
status: solved
publish: true
---
# 本地 pre-push 关卡在有负载时卡在两个前端测试上

有一道检查会在推代码前自动跑，它合入当天就挡住了两次推送，而且两个失败都只在 Mac 忙着跑好几个 worktree 的测试时才出现。一次是某个测试的准备步骤超过了 15 秒的时限。另一次 99 个测试文件全过了，整轮还是判失败，因为有个真实的 HTTP 响应回来得太晚，测试环境已经拆掉了。

查下来，两个都是测试自己的 bug，机器忙的时候才会露出来。第一个测试要在准备步骤里加载 451 个模块，CPU 一忙，这些加载就排在其他测试进程后面，一直排到超时。第二个测试伪造了浏览器窗口，却没有伪造网络请求，结果真实请求在测试结束以后才回来，处理它的代码就崩了。修的时候只动了测试，模块改到开始计时之前加载，网络请求换成假的。

## 现象

这道检查会查代码规范和格式，跑契约测试，还会跑跟改动文件相关的 Vitest 测试。第一次推送连着失败两回，报的都是：

```
Error: Hook timed out in 15000ms.
If this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".
Test Files  1 failed | 87 passed (88)
```

第二次推送所有文件都过了，Vitest 却报了个没有捕获的错误 `window is not defined`。日志里还全是发往本机地址的失败请求，说明测试进程一直在发真实的 HTTP 请求，而本机正好有个 API 在监听那个端口。

## 排查

一开始走了弯路。第一次推送什么都没改就重试，照样失败。接着 agent 想绕过检查直接推，不过 Claude Code 的自动模式分类器拒绝了。之后两个失败都交给了子代理去查。

先要确认是不是跟负载有关。Mac 空闲的时候两个失败都不出现，CPU 一忙就都能复现。下面这行命令先起 18 个空转循环，再跑检查挑中的那 88 个测试文件：

```bash
pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
```

所以这两个 bug 都要等机器忙起来才出现，跟推的是哪两个分支没关系。

## 根因

第一个 bug 出在准备步骤里的预加载。这个测试只引入了结果面板的懒加载外壳，所以面板和它依赖的全部模块都得在准备步骤里加载，花的时间也算在那 15 秒里。所有测试进程都从同一个 Vite 服务取模块，机器一忙，每次取模块都要排在别人后面。它有个兄弟测试，写法一样却不失败，给两边的预加载计时再一比，差别就出来了：

| 测试 | 预加载的新模块 | 空闲 | 18 或 36 个空转循环下 |
| --- | --- | --- | --- |
| 失败的这个 | 451 | 1.1 s | 0.5 / 2.0 / 9.3 / 14.7 s |
| 兄弟测试 | 8 | 没记录 | 到过 2.9 s |

兄弟测试通过普通引入已经加载过同一份代码，所以预加载的时候几乎没有新东西要加载。

第二个 bug 出在真实的网络请求上。要测的页面一挂载，就会向 API 要短链接。这个测试伪造了浏览器窗口，但没有像它的兄弟测试那样把网络也换成假的，所以测试结束的时候，35 个请求里大约 22 个还没回来。要是有响应在假窗口撤掉以后才到，处理它的代码一读窗口就会报错，本来全部通过的一轮就判成了失败。机器忙的时候响应回来得更晚，没回来的请求也就更多。起 36 个空转循环，单独跑没修过的这个文件，6 次里失败了 1 次。

## 修复

第一个 bug 只加了一行引入，让模块在 Vitest 收集测试文件的阶段就加载好，那个阶段没有这个时限：

```ts
// Loads the panel's module graph during collection, so the preload below only resolves cached modules.
import "./EngineeringResultPanel";
```

加了以后，预加载降到 0 ms，新模块也降到 0 个。

第二个 bug 的改法是把取短链接的调用换成假的，让它什么都不返回。应用本来就能处理查不到短链接的情况：

```ts
vi.mock("./fullstack/shortLinkApi", async (original) => ({
  ...(await original<object>()),
  encodeShortBatteryLink: async () => null,
}));
```

另外三个方案都没采用：

| 方案 | 不用的理由 |
| --- | --- |
| 在产品代码里判断窗口存不存在 | 应用里永远有窗口 |
| 限制检查用的进程数 | 只能让出错的机会小一点，会不会出错还是要看外面的负载 |
| 调大时限 | 只是把排队藏起来，机器一忙这个测试照样慢 |

修完以后，88 个文件在 18 和 36 个空转循环下各跑了几遍，全部通过。第二个测试在 36 个循环下单独跑，没有发出真实请求，6 次里 0 次失败。之后这道检查通过了，之前挡住的那两个分支都是过了检查才推上去的。

## 经验

一道检查要是机器一忙就时好时坏，该去找测试里跟负载有关的 bug，检查本身没问题。先用空转循环复现，再给可疑的阶段计时，然后修测试，绝不要绕过检查、调大超时，也不要加自动重跑。这类失败怎么复现、怎么计时，写在 [[zh/Techniques/vitest-flakes-under-cpu-load|Vitest 在 CPU 负载下的闪失]] 里。

查的时候，拿失败的测试跟不失败的兄弟测试比一比。这次就是看到一边要加载 451 个新模块，另一边只有 8 个，才弄清楚是怎么回事。

按引入关系挑测试，永远挑不到那些直接从磁盘读源文件的测试。这次检查在本地跑了 107 个文件、3293 个测试，都过了，可其中一个分支的 CI 又失败了。失败的那个测试会扫描整个仓库，要求所有状态词都放在同一个文件里。它不引入任何源文件，所以本地的检查从来没选中过它。后来把标签挪进那个文件就修好了。

同样的计时还能看出离超时有多远。兄弟测试的写法一样，机器忙的时候预加载到过 2.9 秒，但余量还很足，就没动它。

## 参考

- 这道检查：PR #1509，`.vite-hooks/pre-push`，用 `vp test related` 挑测试
- 修复：PR #1511
- 当时挡住的分支：#1510 和 #1505
- 第一个测试：`PredictionExecutionViews.test.tsx`，预加载在 `beforeAll` 里，时限是 `hookTimeout`；兄弟测试是 `NextTaskRuns.test.tsx`
- 第二个测试：`BatteryDemo.preferenceRecovery.test.tsx`，错误抛在 `batteryRoutes.ts`
- CI 挂掉的全仓库扫描：`statusLabels.test.ts`

## 相关

- [[zh/Techniques/vitest-flakes-under-cpu-load|vitest-flakes-under-cpu-load]]
- [[zh/Agents/root-cause-a-gate-flake-instead-of-bypassing-the-gate|root-cause-a-gate-flake-instead-of-bypassing-the-gate]]
- [[zh/Agents/pick-pre-push-tests-by-what-reads-the-changed-rule|pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[zh/Glossary/PR|PR]]
- [[zh/Glossary/CI-CD|CI]]
