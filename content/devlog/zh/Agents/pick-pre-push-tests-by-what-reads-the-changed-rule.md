---
type: agent-lesson
date: 2026-12-20
tags: [testing, ci, review]
---
# 按规则的读者挑 pre-push 测试

**错误**：把一条共享规则放宽到覆盖内置示例后，本地只跑了文件名跟改动对得上的五个测试文件（170 passed），就 push 了。CI 在另外两个文件里失败：一个拿示例的字节当「私有上传」的 fixture，另一个特意断言了旧规则。本地跑这两个文件，失败五个测试。

**根因**：凡是 fixture 匹配这条规则的测试，结果都变了。我挑测试时看的文件名，只看得出规则定义在哪；默认旧结果的那两个测试，文件名说的是别的功能。

**以后的规则**：
- 为规则改动挑测试前，在 `tests/` 里搜这条规则匹配的登记表、id 和 fixture 文件，再搜断言旧结果的地方。命中的文件全跑。
- 改动改变的是现有规则的返回值，而不是新增一条路径时，push 前把整个包的测试集跑一遍。这次花了 14 分钟；CI 红一轮，代价更大。
- 特意钉住旧规则的测试，是有人做过的决定。单独一个提交改它，并在 PR 正文里写明新结果为什么安全。

**来源**：[[zh/Cases/Debug/2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed|2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
