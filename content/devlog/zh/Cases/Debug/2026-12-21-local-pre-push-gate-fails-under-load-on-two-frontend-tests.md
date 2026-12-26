---
type: case-debug
date: 2026-12-21
tags: [debug, frontend, react, testing, vitest, ci]
aliases: [推代码被钩子拦了, 机器一忙测试就挂, beforeAll 超时, fetch 没有 mock, 前端测试偶发失败]
status: solved
publish: true
---
# 本地 pre-push 关卡在有负载时卡在两个前端测试上

推代码前自动跑的检查，合入当天就挡住了两次推送，而且两个失败都只在 Mac 忙着跑好几个 worktree 的测试时才出现。一次是某个测试的准备步骤跑满 15 秒超时，另一次 99 个测试文件全过了，整轮还是判失败，因为有个真实的 HTTP 响应回来时，测试环境已经拆掉了。

两个都是依赖负载的测试 bug。第一个测试在准备步骤里加载 451 个模块，CPU 一忙就排在其他测试进程后面，一直排到超时。第二个测试伪造了浏览器窗口，却没有伪造网络请求，真实请求在测试结束以后才回来，处理它的代码就崩了。修复只动测试，模块改到开始计时之前加载，网络请求换成假的。

## 现象

这道检查会跑代码规范、契约测试、格式，还有跟改动文件相关的 Vitest 测试。第一次推送连着失败两回，报的都是：

```
Error: Hook timed out in 15000ms.
If this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".
Test Files  1 failed | 87 passed (88)
```

第二次推送所有文件都过了，Vitest 却报了个没人接住的错误 `window is not defined`。日志里还全是发往本机地址的失败请求，说明测试进程一直在向正好监听那个端口的 API 发真实的 HTTP 请求。

## 排查

一开始走了弯路。第一次推送原样重试，照样失败。接着 agent 想绕过检查直接推，Claude Code 的自动模式分类器拒绝了。之后两个失败都交给了子代理去查。

先要确认是不是跟负载有关。两个失败在空闲的 Mac 上都不出现，一上 CPU 负载都能复现。下面这行先起 18 个空转循环，再跑检查挑中的那 88 个测试文件：

```bash
pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
```

所以这两个 bug 等的是机器负载，跟推的是哪两个分支没关系。

## 根因

第一个 bug 出在准备步骤里的预加载。这个测试只引入了结果面板的懒加载外壳，面板和它依赖的全部模块都得在准备步骤里加载，时间算进那 15 秒。所有测试进程都从同一个 Vite 服务取模块，机器一忙，每次取模块都要排在别人后面。给预加载计时，再跟写法一样却不失败的兄弟测试一比，差别就出来了：

| 测试 | 预加载的新模块 | 空闲 | 18 或 36 个空转循环下 |
| --- | --- | --- | --- |
| 失败的这个 | 451 | 1.1 s | 0.5 / 2.0 / 9.3 / 14.7 s |
| 兄弟测试 | 8 | 没记录 | 到过 2.9 s |

兄弟测试早就通过普通引入加载了同一份代码，预加载几乎没多出什么。

第二个 bug 是真实的网络请求。被测页面一挂载就会向 API 要短链接。这个测试伪造了浏览器窗口，却跟它的兄弟测试不一样，没有伪造网络，测试结束时 35 个请求里大约 22 个还没回来。哪个响应在假窗口撤掉以后才到，处理它的代码一读窗口就报错，把本来全绿的一轮判成失败。有负载时响应回来得晚，没回来的请求也更多。在 36 个空转循环下单跑原来这个文件，6 次里失败了 1 次。

## 修复

第一个 bug 只加一行引入，把加载挪到 Vitest 收集测试文件的阶段，那里没有这个时限：

```ts
// Loads the panel's module graph during collection, so the preload below only resolves cached modules.
import "./EngineeringResultPanel";
```

预加载降到 0 ms、0 个新模块。

第二个 bug 把取短链接的调用换成假的，什么都不返回，应用查不到短链接时本来就是这么处理的：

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
| 限制检查用的进程数 | 只能把出错的机会收窄，结果还是由外面的负载决定 |
| 调大时限 | 只是把排队藏起来，机器一忙这个测试照样慢 |

修完以后，88 个文件在 18 和 36 个空转循环下各跑了几遍，全部通过。第二个测试在 36 个循环下单跑，没有发出真实请求，6 次里 0 次失败。之后检查过了，挡住的那两个分支都经过它推了出去。

## 经验

检查在有负载时才时灵时不灵，要去找依赖负载的测试 bug，检查本身没问题。用空转循环复现，量可疑的阶段，修测试，绝不绕过检查、调大超时或加重跑。这类失败怎么复现、怎么计时，写在 [[zh/Techniques/vitest-flakes-under-cpu-load|Vitest 在 CPU 负载下的闪失]]。

拿失败的测试跟不失败的兄弟测试比一比。这次能看出机制，靠的就是 451 个新模块对 8 个。

按引入关系挑测试，永远挑不到从磁盘读源文件的测试。检查在本地过了以后（107 个文件、3293 个测试），其中一个分支的 CI 又挂了，挂在一个扫全仓库的测试上，它要求所有状态词都放在同一个文件里。它不引入任何源文件，所以从来没选中过。把标签挪进那个文件就修好了。

同一套计时也能看出还剩多少余量。兄弟测试的预加载在有负载时到过 2.9 秒，写法一样，但余量很足，就没动它。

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
