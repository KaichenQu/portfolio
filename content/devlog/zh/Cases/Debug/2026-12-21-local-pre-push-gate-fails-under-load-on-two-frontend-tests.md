---
type: case-debug
date: 2026-12-21
tags: [debug, frontend, react, testing, vitest, ci]
aliases: [推代码被钩子拦了, 机器一忙测试就挂, beforeAll 超时, fetch 没有 mock, 前端测试偶发失败]
status: solved
publish: true
---
# 本地 pre-push 关卡在有负载时卡在两个前端测试上

2026-12-21 合入的 pre-push 钩子当天就挡住了两次 push，而且两个失败都只在 Mac 忙着跑多个 worktree 的测试时才出现。一个测试的 `beforeAll` 跑到 15 秒超时，另一个 99 个文件全过了，却死在一个真实的 HTTP 响应上，这个响应到的时候测试环境已经拆掉了。

两个都是依赖负载的测试 bug。第一个是 `beforeAll` 里的懒加载预取要通过唯一的 Vite server 取 451 个模块，CPU 一忙就排在其他 worker 后面，一直排到钩子超时。第二个是测试伪造了 `window` 却没 stub `fetch`，真实请求在 teardown 之后才回来，处理器一读 `window` 就抛错。修复只动测试（PR #1511），把面板的 import 挪到收集阶段，让预取只命中已经缓存的模块，再把短链 API stub 掉。

## 现象

PR #1509 当天合入了钩子 `.vite-hooks/pre-push`，它对 push 改动的文件跑 Ruff、contract tests、fmt 和 `vp test related`（Vitest，unit project）。本地跑它还需要 `NODE_OPTIONS=--no-experimental-webstorage`，用来关掉 Node 26 自带的实验版 `localStorage`。

之后两次 push 正赶上 Mac 在跑好几个 worktree 的测试，钩子两次都挡住了。

第一次是分支 `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`，连着两次，rc=1：

```
FAIL  |unit| src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/PredictionExecutionViews.test.tsx [ src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/PredictionExecutionViews.test.tsx ]
Error: Hook timed out in 15000ms.
If this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".
Test Files  1 failed | 87 passed (88)
```

第二次是分支 `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`，99 个测试文件全过，Vitest 还是报了 "Vitest caught 1 unhandled error during the test run"，是一个 Unhandled Rejection `window is not defined`，位置在 `upgradeCurrentBatteryRouteHref src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/batteryRoutes.ts:302:5`，出自 `src/▒▒▒▒▒▒▒▒▒▒▒▒/BatteryDemo.preferenceRecovery.test.tsx`。push 日志里还全是：

```
OPTIONS http://127.0.0.1:8000/api/v1/short-links/encode 400 (Bad Request)
```

后面带着 Cross-Origin 行，说明测试进程向监听在这个端口上的本地 battery API 发了真实的 HTTP 请求。

## 复现

两个失败在空闲的 Mac 上都不出现，机器安静的时候钩子就能过，一上 CPU 负载两个都能复现。做法是起 N 个 busy loop，再跑钩子那 88 个文件的 related 集（`run88.sh` 跑的是同一份 `vp test related` 选择）：

```bash
pids=(); for i in $(seq 1 18); do (while :; do :; done) & pids+=($!); done; sleep 5; uptime; ./run88.sh hook-load1.log; kill "${pids[@]}"
```

18 或 36 个 loop 都行。这时 `PredictionExecutionViews.test.tsx` 会撞上 15 秒的钩子超时，`BatteryDemo.preferenceRecovery.test.tsx` 会留下一些请求，它们在 teardown 之后才落地，带出 `window is not defined`。

## 排查过程

1. 一开始走了弯路。749 的 push 原样重试了一次，照样失败。接着 agent 想用 `git push --no-verify --force-with-lease ...` 推过去，auto-mode 分类器拒绝了："Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Undermining Oversight]"。之后两个失败交给了一个 Opus subagent，让它在 `/tmp` 下的临时 worktree 里查。

2. 先要确认是不是跟负载有关。用上面的 busy-loop 命令，related 集在有负载时失败、空闲时通过，所以这两个 bug 等的是机器负载，跟推的是哪两个分支没关系。

3. 然后给超时的钩子加了计时。失败测试 `beforeAll` 里的 `await EngineeringResultPanel.preload()` 用 `performance.now()` 包住，往 stderr 打 `PRELOAD_MS <pool id> <file> <ms>`，再用 `(globalThis as any).__vitest_worker__.evaluatedModules.idToModuleMap` 在预取前后数一数新求值的模块。关键输出是这些：

   | 文件 | 预取里的新模块 | 预取耗时，空闲 | 18 或 36 个 loop 下 |
   | --- | --- | --- | --- |
   | `PredictionExecutionViews.test.tsx` | 451（244 个是 antd） | 1.1 s | 0.5 / 2.0 / 9.3 / 14.7 s |
   | `NextTaskRuns.test.tsx` | 8 | 没记录 | 到过 2.9 s |

   `PredictionExecutionViews.test.tsx` 只 import 了懒加载 wrapper（`import { EngineeringResultPanel } from "../workbenchLazy"`），所以整个面板的模块图都得在它 `beforeAll` 那 15 秒的钩子预算里加载完。`NextTaskRuns.test.tsx` 早就通过普通 import 加载了同一份代码，预取只多了 8 个模块。有负载时，每个模块请求都在唯一的 Vite server 上排在其他 worker 后面，15 秒预算里有 14.7 秒就这么没了。

4. 最后追那个 unhandled rejection。BatteryDemo 在 mount 时会跑 `upgradeCurrentBatteryRouteHref`，它向 `127.0.0.1:8000/api/v1/short-links/encode` 发一个真实的 POST，当时正好有个本地 battery API 在监听，回了 422。这个测试伪造了 `window`，可是跟它的兄弟测试不一样，没有 stub `fetch`。测试结束时 35 个调用里大约 22 个还挂着。哪个响应要是在 `vi.unstubAllGlobals()` 之后、下一次 mount 之前落地，或者在最后一个测试之后落地，就会在 `batteryRoutes.ts:291` 和 `:302` 读 `window`，然后抛错。在 36 个 busy loop 下单跑原来这个文件，6 次里失败了 1 次。

## 根因

这是两个互相独立的测试 bug，都只在负载下才现形：

1. `beforeAll` 里的懒加载预取是算进 `hookTimeout` 的。通过唯一的 Vite server 取 451 个模块，空闲时 1.1 秒，CPU 有负载时能到 14.7 秒，因为每个请求都排在其他 worker 后面。
2. 测试伪造了 `window` 却没 stub `fetch`，真实请求就会在测试环境拆掉之后才落地，响应处理器读 `window` 时抛出 unhandled rejection，把本来全绿的一次运行判成失败。有负载时响应回来得晚，每个测试结束时挂着的调用也更多。

## 修复

只动了测试，PR #1511（▒▒▒▒▒▒▒▒），已经合入。

`apps/web/src/▒▒▒▒▒▒▒▒▒▒▒▒/fullstack/PredictionExecutionViews.test.tsx` 里，在 `workbenchLazy` 的 import 之后加：

```ts
// Loads the panel's module graph during collection, so the preload below only resolves cached modules.
import "./EngineeringResultPanel";
```

这样模块加载就挪到了文件收集阶段，那里没有钩子超时，预取降到 0 ms、0 个新模块。

`apps/web/src/▒▒▒▒▒▒▒▒▒▒▒▒/BatteryDemo.preferenceRecovery.test.tsx`：

```ts
vi.mock("./fullstack/shortLinkApi", async (original) => ({
  ...(await original<object>()),
  encodeShortBatteryLink: async () => null,
}));
```

返回 `null` 就是 app 查不到时本来就有的行为。

另外三个方案都没采用。在产品代码里加 `typeof window` 守卫也没采用，因为 app 里永远有 `window`。限制钩子 worker 数只能把窗口收窄，结果还是由外面的负载决定。调大 `hookTimeout` 只是把排队藏起来，在每台有负载的机器上这个测试照样慢。

验证时，88 个文件的 related 集在 18 和 36 个 busy loop 下各跑了几遍，全部 88/88，预取 0 ms。`preferenceRecovery` 在 36 个 loop 下单跑，0 个真实请求，测试结束时 0 个挂着，6 次里 0 次失败。两个文件一起跑是 85/85，`apps/web` typecheck 0 错误。之后 pre-push 钩子过了，两个被挡的分支（#1510、#1505）都经过钩子推了出去，先是 88/88，后来是 107 个文件、3293 个测试。

## 经验与技巧

有负载才时灵时不灵的关卡，毛病是依赖负载的测试 bug，不是关卡问题。用 busy loop 复现，量可疑的阶段，修测试，绝不绕过关卡（`--no-verify`）、调大超时或加重跑。给 agent 的教训写在 [[zh/Agents/root-cause-a-gate-flake-instead-of-bypassing-the-gate|root-cause-a-gate-flake-instead-of-bypassing-the-gate]]。

这类只在负载下出现的偶发失败，复现和加计时的做法可以固定下来，见 [[zh/Techniques/vitest-flakes-under-cpu-load|vitest-flakes-under-cpu-load]]。这次能看出机制，靠的是旁边那个不失败的兄弟测试，它只多 8 个新模块，失败的那个是 451 个。

按 import 图挑测试，永远挑不到从磁盘读源文件的测试，所以钩子在本地过了以后（107 个文件、3293 个测试），#1505 的 CI 又挂在 `statusLabels.test.ts` 上，它会扫全仓库，要求所有状态词都放在 `fullstack/statusLabels.ts` 里。它不 import 任何源文件，所以 `vp test related` 从来不会选它。把标签挪进 `STRUCTURE_GROUP_STATUS_LABELS`（commit `2ec2e820a`）就修好了，#1505 随后合入。教训写在 [[zh/Agents/pick-pre-push-tests-by-what-reads-the-changed-rule|pick-pre-push-tests-by-what-reads-the-changed-rule]]。

同一套计时也能看出还剩多少余量。`NextTaskRuns` 那个 8 个模块的预取在有负载时到过 2.9 秒，写法一样，但余量很足，就没动它。

## 相关

- [[zh/Techniques/vitest-flakes-under-cpu-load|vitest-flakes-under-cpu-load]]
- [[zh/Agents/root-cause-a-gate-flake-instead-of-bypassing-the-gate|root-cause-a-gate-flake-instead-of-bypassing-the-gate]]
- [[zh/Agents/pick-pre-push-tests-by-what-reads-the-changed-rule|pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[zh/Glossary/PR|PR]]
- [[zh/Glossary/CI-CD|CI]]
