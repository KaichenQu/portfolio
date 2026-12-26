---
type: agent-lesson
date: 2026-12-20
tags: [cache, backend, testing, review]
aliases: [哈希对不上但不报错, 缓存规则悄悄失效, 改了示例文件, 写死的 SHA 过期]
---
# 文件字节一变就悄悄失效的 digest 规则

**错误**：一条规则让各任务共享「短刀模板」的同一份缓存零件清单，判断方式是拿文件的 SHA-256 跟模板登记表里的 digest 比。更早的一个 PR 改了内置示例的字节，只更新了发文件的那张表，于是每个新任务绑定的文件 digest 都对不上，规则一律回答「私有」。注释和提交信息都说这个示例是共享的。没有任何报错，只是每个新任务多一次冷读。

**根因**：规则靠抄进另一张表的 digest 认文件，没有通过发文件的那张表。digest 查找除了查不到没有别的失败方式，而查不到跟第一次读分不出来。

**以后的规则**：
- 规则以发文件的登记表为准，当前版本和该表记录的历史版本都要认。
- 用入口实际发出的身份来测（把示例绑定给一个新任务，对那份文件断言），不要用从规则所读的表里抄来的 digest。
- 注释或提交信息写着「X 是共享的」「X 有缓存」时，push 前用一条成员表达式验证一下。
- 改内置文件的字节时，在整个仓库里搜它的旧 digest；每处命中都是一条从此会查不到的规则。

**来源**：[[zh/Cases/Debug/2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed|2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
