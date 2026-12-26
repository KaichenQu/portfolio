---
type: case-design
date: 2026-12-01
tags: [design, multi-agent, performance, sqlite, frontend, review, git]
aliases: [网页打开太慢, Codex 多开并行, 数据库加索引, 报告没写完就触发, 快速档没生效]
status: solved
publish: true
---
# 四个并行 Codex 提速内部招聘站点与规则审查

resume-check 是内部招聘工具，网站底下只有单个 SQLite 数据库文件，跑在配置很小的服务器上。我发现页面打开慢，就让人查原因，顺带审一下评分规则和其它隐患，中途又加了存储和数据库索引的检查，做完直接合并上线，不用再问。干活的是四个并行的 AI 编程会话，各用各的代码副本，写完由四个独立的审查员先读一遍再合并。

改完以后六个页面打开都快了。最慢的人才库匹配页，在限速的浏览器里从 3,945 ms 降到 1,727 ms。慢的原因有好几处，比如服务端把每个候选人的原文摘录一起返回，没登录的访客在查会话之前就下完了登录后应用的代码。审查撤回了首轮 75 个提交里的 3 个，重做了 2 个，撤回的里面有一个是借修 bug 的名义改了评分规则。还有一部分等待改代码省不掉，线上首字节的 555 ms 里，有 368 ms 花在建立连接上。

![四个并行会话交了 75 个提交，四个独立审查员读过，最后排成一条线，共 95 个提交进了主分支。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.workflow-split.svg)

## 做法

1. 按改动的文件来分工。评分规则、服务端提速加索引、前端提速、正确性排查各占一个分支，也各有自己的 [[zh/Glossary/worktree|worktree]]，就是从同一个仓库拉出来的工作目录。一开始不是这样，起初只有一个会话扛所有的活，后来我要求多开几个并行，它才收窄到只管评分规则。
2. 主会话把跑腿的活分出去。我又插了一次话，让它们把读代码、测量、改文件和跑测试交给子代理，别把主模型的快速档花在这上面。
3. 每个分支配一个审查员。审查员只读不改，用的是另一个模型，只回答一个问题：这是修 bug，还是借修 bug 之名改规则？
4. 几个分支排成一条线合起来。以其中一个分支为底，把另外三个的提交逐个摘进来，不留合并提交。有两个分支带了同一个补丁，只摘了一次。

测速用的是本地副本，里面有 730 份简历、4 个开放岗位。浏览器做了限速，CPU 降到四分之一，延迟 100 ms，下行 400 kB/s。

## 结果

| 页面 | 之前（ms） | 之后（ms） | 变化 |
| --- | ---: | ---: | ---: |
| 人才库匹配页 | 3,945 | 1,727 | -56% |
| 岗位页 | 2,851 | 1,533 | -46% |
| 简历详情 | 1,951 | 1,201 | -38% |
| 首页 | 1,898 | 1,248 | -34% |
| 人才库 | 1,683 | 1,335 | -21% |
| 登录页 | 1,589 | 814 | -49% |

![六个页面改动前后各要多久才能用，六个都变短了。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.page-load-before-after.svg)

其中几个原因如下，每条都在修复前后各测了一次：

| 原因 | 之前 | 之后 |
| --- | --- | --- |
| 候选人列表把每条检查项的原文摘录都带上了 | 1,375,595 B，52.3 ms | 148,722 B，12.0 ms |
| 人才库匹配列表也一样 | 3,712,690 B，136.3 ms | 436,886 B，31.3 ms |
| 复核页逐条查重复简历的原件 | 29 条查询，34.5 ms | 5 条查询，8.3 ms |
| 没登录的访客下载了登录后应用的代码 | 339,140 B，17 个请求 | 154,561 B，9 个请求 |
| 首页的页面代码拖住了第一个数据请求 | 1,486 ms 才发出 | 764 ms 发出 |
| 630 行的列表，每行都挂两个悬停提示 | 切标签要跑 957 ms 脚本 | 366 ms |
| 全文搜索给每条命中都算一段摘要，再扔掉大半 | 670 条命中要 106.1 ms | 6.3 ms |

![六项服务端查询改动前后的常见耗时，六项都变短了。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.api-latency-before-after.svg)

索引新加了 5 个，在那份数据库上一共占 172,032 B，加之前先查了代码里 89 处 SQL 的查询计划。旧索引一条没删，其中手机号和邮箱那两个在老数据上没命中过，但这些字段一旦填上，查询就会用到。

线上剩下的等待主要是网络。从我的 Mac 上测，登录页的首字节要 555 ms：

```text
login 200 844B ttfb=0.554808s connect=0.184111s tls=0.368013s
```

网络往返一趟约 185 ms，建立连接再协商加密要走两趟，这时候请求还没到服务端。这部分改应用代码动不了。

![首字节前的 555 ms 分成三段：建立连接 184 ms，协商加密 184 ms，服务端处理和回传 187 ms。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.ttfb-breakdown.svg)

最后一共 95 个提交进了主分支，测试从 329 条涨到 469 条，全部通过。合并前想读一下线上的配置，拿新代码先验一遍，权限检查没放行。主控会话凭审查的结论合并了，部署后立刻在服务器上跑规则检查，通过了。线上只按规则重算了一遍分数，606 份已打分的简历里改了 8 份。

## 审查

| 部分 | 审查发现 | 处理 |
| --- | --- | --- |
| 评分 | 把校名拆开以后拿去配简称，「北京联合大学/北京」从 60 分抬成了「北京大学」的 100 分 | 撤回重做，拆开的部分只认全名或列出的别名 |
| 评分 | 没有摘录时的最高分从 50 改到 40，还把老测试的预期总分从 65.6 改写成 62.2 | 撤回，留给我定 |
| 评分 | 给代码里根本写不出来的存储状态加了防护 | 撤回 |
| 评分 | 修学历排序的时候，丢掉了缺开始年份时用结束日期兜底的逻辑 | 重做，恢复兜底 |
| 正确性 | 新加的标志只在加列那次填过，版本回滚再重新部署以后，新写入的行会悄悄掉出人才库匹配 | 每次打开数据库都刷新这个标志 |
| 服务端提速 | 新旧代码的 4,880 组输出除了数据库大小全都一样，但指定了索引名的查询，碰上同名的旧定义索引会报错 | 放行，定义不一样的索引现在会重建 |
| 前端提速 | 页面代码连续两次加载失败后没有恢复按钮，键盘第一次聚焦时行提示不展开 | 两处都修了 |

最高分那处改动，就是从改写的测试里露出来的。修 bug 的提交如果改了老测试的预期值，里面多半有还没人拍板的规则改动。两处数据库的问题单独记进了 [[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|SQLite 迁移要扛住回滚与 INDEXED BY 定义漂移]]。

## 弯路

主控起初等各路交报告，只看文件是不是空的：

```bash
until [ -s "$R" ]; do sleep 30; done; sleep 20
```

结果两次都在会话还没写完的时候就触发了。一份报告里还留着 14 处没填的占位符，另一份才写了 29 行，完整版有 169 行。后来换成同时等两个条件，一是隔 45 秒连查两次终端都空闲，二是报告里出现收尾的标题（[[zh/Agents/watch-worker-idle-and-marker-not-file-size|守候子代理报告要看终端空闲与结束标记]]）。

我还让人查 Codex 有没有「ultra fast」档。它的功能列表里写着有，可模型清单里只有普通的快速档，叫 priority。最后直接起会话实测，才有了定论：

```bash
codex -m gpt-6.2-astra -c model_reasoning_effort=high -c service_tier=ultrafast ...
```

状态栏上只有一条警告，看不到快速档的标记，也就是说 Codex 把不认识的档位悄悄丢掉了，会话按普通速度在跑。这个会话关掉以后，换成 priority 重新起了。

## 范围

没有摘录时的最高分要不要从 50 降到 40，留给我来定，因为提示词两头都有依据，改了会牵动以前的总分。把服务器搬近一点或者加 CDN，能压掉那约 370 ms 的建连耗时，但这是网络布局的事，没放进这一轮。线上也没有用语言模型重新打分，因为评分细则和提示词都没改。

## 经验

报告文件有了内容，还不能说明报告写完了。这次守候两次误触发，以后我会等终端空闲和收尾标题都出现再开始审。

给工具传了新的开关或档位，要看一眼跑着的会话实际用的是什么。Codex 碰到不认识的档位，只出一条警告就把它丢掉，按普通速度跑了（[[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]）。

迁移时从别的数据算出来的标志，每次打开数据库都要刷新，这样回滚过也不会留下过期的值。查询里指定了索引名的，跑之前要先核对索引的定义，不对就修好。

让人做独立审查的时候，直接问是修 bug 还是改规则，动到老测试预期值的改动都要核对。

几个分支逐个提交地合起来时，先比一比补丁。同一个补丁在两个分支上算出来的 id 一样，重复的就能跳过：

```bash
git show <sha> | git patch-id --stable
```

## 参考

- 档位的设置：`service_tier`（`ultrafast` 不认，`priority` 有效）；每个模型有哪些档位写在 `~/.codex/models_cache.json`
- 索引和迁移：`src/resume_check/store.py`；那个标志是 `has_pool_record`，指定索引名用的是 `INDEXED BY`
- 搜索摘要：`src/resume_check/search.py` 里的 `snippet()`
- 校名规则：`src/resume_check/schools.py`；最高分的限制：`src/resume_check/score.py`

## 相关

- [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|PriceAction-AB 的 Quiet Desk 改版：4 个并行 agent 与实际踩坑]]
- [[zh/Cases/Design/2026-11-21-acceptance-gates-for-a-delegated-ui-redesign|委托另一组 agent 改版界面的验收关卡]]
- [[zh/Techniques/parallel-claude-code-sessions-with-git-worktrees|git worktree 中并行的 Claude Code 会话]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]
- [[zh/Techniques/dump-then-grep-strings-from-binaries|二进制字符串的导出与搜索]]
- [[zh/Agents/watch-worker-idle-and-marker-not-file-size|守候子代理报告要看终端空闲与结束标记]]
- [[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|SQLite 迁移要扛住回滚与 INDEXED BY 定义漂移]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|YAGNI 与当前需求]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|修复前复现，修复后原样验证]]
- [[zh/Cheatsheets/git|git]] · [[zh/Cheatsheets/process-network|process-network]] · [[zh/Glossary/SPA|SPA]] · [[zh/Glossary/Playwright|Playwright]] · [[zh/Glossary/worktree|worktree]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/SSH|SSH]] · [[zh/Glossary/LLM|LLM]]
