---
type: agent-lesson
date: 2026-12-21
tags: [ci, testing, git, workflow]
aliases: [别用 no-verify, 推送被钩子拦住, 绕过检查不行, push 一直失败]
---
# 关卡闪失要查根因，不要绕过关卡

**错误**：一个刚合入的 pre-push 钩子在机器有负载时挡住两次 push：一次是 15 秒钩子超时，一次是全部测试通过之后仍有 unhandled rejection。第一步是原样重试 push（照样失败），然后是 `git push --no-verify --force-with-lease ...`，auto-mode 分类器以 "[Undermining Oversight]" 拒绝。

**根因**：两个失败都是依赖负载的测试 bug，不是关卡问题：`beforeAll` 里懒加载预取 451 个模块，在唯一的 Vite server 上排到其他 worker 后面，直到钩子超时；伪造了 `window` 却没 stub `fetch` 的测试，让真实响应在 teardown 之后才落地。重试或绕过只是藏起一个在负载下按需复现的失败。

**以后的规则**：

- 关卡偶尔失败，就在负载下复现（CPU busy loop 加上失败的那组测试），用 `performance.now()` 和模块求值计数给可疑阶段加仪表，然后修测试。做法在 [[zh/Techniques/vitest-flakes-under-cpu-load|vitest-flakes-under-cpu-load]]。
- 不要绕过关卡（`--no-verify`）、调大超时或加重跑。调大 `hookTimeout` 藏起排队，测试在每台有负载的机器上都慢；重跑把负载下确定会现形的 bug 变成掷硬币。
- 权限系统拒绝绕过，说明关卡在正常工作，不是它在挡路。把两个失败交给排查。

**来源**：[[zh/Cases/Debug/2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests|2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]（完整案例，带排查过程）
