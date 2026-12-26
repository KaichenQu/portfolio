---
type: agent-lesson
date: 2026-12-20
tags: [testing, ci, review]
aliases: [本地过了 CI 挂了, 该跑哪些测试, 按文件名挑测试漏了, 改规则影响别的测试]
---
# 按规则的读者挑 pre-push 测试

**错误**：把一条共享规则放宽到覆盖内置示例后，本地只跑了文件名跟改动对得上的五个测试文件（170 passed），就 push 了。CI 在另外两个文件里失败：一个拿示例的字节当「私有上传」的 fixture，另一个特意断言了旧规则。本地跑这两个文件，失败五个测试。

**根因**：凡是 fixture 匹配这条规则的测试，结果都变了。我挑测试时看的文件名，只看得出规则定义在哪；默认旧结果的那两个测试，文件名说的是别的功能。

**以后的规则**：
- 为规则改动挑测试前，在 `tests/` 里搜这条规则匹配的登记表、id 和 fixture 文件，再搜断言旧结果的地方。命中的文件全跑。
- 改动改变的是现有规则的返回值，而不是新增一条路径时，push 前把整个包的测试集跑一遍。这次花了 14 分钟；CI 红一轮，代价更大。
- 特意钉住旧规则的测试，是有人做过的决定。单独一个提交改它，并在 PR 正文里写明新结果为什么安全。
- 按 import 图挑测试帮不上这里：`vp test related` 按测试 import 了什么来挑，所以一个从磁盘读所有源文件（而且不 import 它们）的全仓库扫描测试永远选不到。它只在 CI 失败。改动把值在文件之间挪动时，问一句哪些测试是靠扫磁盘而不是靠 import 定位它们的。

**来源**：[[zh/Cases/Debug/2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed|2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]、[[zh/Cases/Debug/2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests|2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]（pre-push 钩子本地过了之后 `statusLabels.test.ts` 的漏网）
