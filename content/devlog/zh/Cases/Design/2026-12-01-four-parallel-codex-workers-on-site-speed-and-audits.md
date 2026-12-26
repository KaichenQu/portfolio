---
type: case-design
date: 2026-12-01
tags: [design, multi-agent, performance, sqlite, frontend, review, git]
aliases: [网页打开太慢, Codex 多开并行, 数据库加索引, 报告没写完就触发, 快速档没生效]
status: solved
publish: true
---
# 四个并行 Codex 提速内部招聘站点与规则审查

resume-check 是内部招聘网站，数据都放在一个 SQLite 数据库文件里，跑在配置很小的服务器上。我发现页面打开慢，就让 AI 去查原因，顺带检查评分规则和其他隐患，中途又加了存储和数据库索引的检查，还交代做完直接合并上线，不用再问我。干活的是四个并行的 AI 编程会话，各用各的代码副本，写完先由四个独立的审查员读一遍，再合并。

改完以后六个页面打开都快了。最慢的人才库匹配页，在限速的浏览器里从 3,945 ms 降到 1,727 ms。慢的原因有好几处，比如服务端返回候选人的时候，把每个人的原文摘录也一起带上了，还有访客没登录的时候，网站还没查登录状态，就让浏览器把登录以后才用得到的代码都下载了。审查以后，首轮 75 个提交里撤回了 3 个，重做了 2 个，撤回的里面有一个说是修 bug，其实改了评分规则。还有一部分等待时间靠改代码省不掉，因为线上要等 555 ms 才收到第一个字节，其中 368 ms 花在建立连接上。

![四个并行会话交了 75 个提交，四个独立审查员读过，最后排成一条线，共 95 个提交进了主分支。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.workflow-split.svg)

## 做法

1. 按改动的文件来分工。评分规则、服务端提速加索引、前端提速、正确性排查各占一个分支，也各有自己的 [[zh/Glossary/worktree|worktree]]，就是从同一个仓库拉出来的工作目录。一开始不是这样分的，当时所有的活都由一个会话来干，后来我要求多开几个会话并行，它才改成只管评分规则。
2. 主会话把杂活分给子代理。我中途又提了一次要求，让它们把读代码、测量、改文件和跑测试都交给子代理，因为主模型开着快速档，不该拿来干这些杂活。
3. 每个分支配一个审查员。审查员只读不改，用的是另一个模型，只回答一个问题：这个改动真的是在修 bug，还是借着修 bug 的名义改了规则？
4. 最后把几个分支接成一条线。以其中一个分支为基础，把另外三个分支的提交逐个 cherry-pick 过来，不产生合并提交。有两个分支里有同一个补丁，只 cherry-pick 了一次。

测速用的是本地副本，里面有 730 份简历、4 个开放岗位。测的时候给浏览器限了速，CPU 降到四分之一，延迟 100 ms，下行 400 kB/s。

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

下面是其中几个变慢的原因，每个都在修复前后各测了一次：

| 原因 | 之前 | 之后 |
| --- | --- | --- |
| 候选人列表把每条检查项的原文摘录都带上了 | 1,375,595 B，52.3 ms | 148,722 B，12.0 ms |
| 人才库匹配列表也一样 | 3,712,690 B，136.3 ms | 436,886 B，31.3 ms |
| 复核页逐条查重复简历的原件 | 29 条查询，34.5 ms | 5 条查询，8.3 ms |
| 访客还没登录，就把登录后才用的应用代码下载了 | 339,140 B，17 个请求 | 154,561 B，9 个请求 |
| 首页的页面代码拖住了第一个数据请求 | 1,486 ms 才发出 | 764 ms 发出 |
| 630 行的列表，每行都挂两个悬停提示 | 切标签要跑 957 ms 脚本 | 366 ms |
| 全文搜索给每条命中都算一段摘要，再扔掉大半 | 670 条命中要 106.1 ms | 6.3 ms |

![六项服务端查询改动前后的常见耗时，六项都变短了。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.api-latency-before-after.svg)

数据库新加了 5 个索引，在那份数据库上一共占 172,032 B，加之前先查了代码里 89 处 SQL 的查询计划。旧索引一个都没删。其中手机号和邮箱那两个，在老数据上没有查询用到过，但这些字段一旦填上，查询就会用到。

线上剩下的等待时间主要花在网络上。从我的 Mac 上测，登录页要等 555 ms 才收到第一个字节：

```text
login 200 844B ttfb=0.554808s connect=0.184111s tls=0.368013s
```

网络往返一趟约 185 ms，建立连接再协商加密要走两趟，走完这两趟，请求才会到服务端。这部分时间靠改应用代码省不掉。

![首字节前的 555 ms 分成三段：建立连接 184 ms，协商加密 184 ms，服务端处理和回传 187 ms。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.ttfb-breakdown.svg)

最后一共 95 个提交进了主分支，测试从 329 条涨到 469 条，全部通过。合并前本来想读一下线上的配置，用它把新代码先验一遍，但是权限检查没放行。主控会话就根据审查的结论合并了，部署后立刻在服务器上跑规则检查，结果通过了。线上的分数只按规则重算了一遍，606 份已打分的简历里有 8 份变了。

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

最高分那处改动能发现，就是因为提交里把老测试也改了。修 bug 的提交如果改了老测试的预期值，里面多半有还没人同意过的规则改动。两处数据库的问题单独记进了 [[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|SQLite 迁移要扛住回滚与 INDEXED BY 定义漂移]]。

## 弯路

主控会话一开始等各个会话交报告的时候，只看报告文件是不是空的：

```bash
until [ -s "$R" ]; do sleep 30; done; sleep 20
```

结果有两次，会话还没写完报告，它就以为写好了。一份报告里还留着 14 处没填的占位符，另一份才写了 29 行，完整版有 169 行。后来换成同时等两个条件，一是隔 45 秒连查两次终端都空闲，二是报告里出现收尾的标题（[[zh/Agents/watch-worker-idle-and-marker-not-file-size|守候子代理报告要看终端空闲与结束标记]]）。

我还让 AI 查过 Codex 有没有「ultra fast」这个档位。Codex 的功能列表里写着有，可模型清单里只有普通的快速档，叫 priority。最后直接开了个会话实测，才弄清楚：

```bash
codex -m gpt-6.2-astra -c model_reasoning_effort=high -c service_tier=ultrafast ...
```

状态栏上只有一条警告，看不到快速档的标记，也就是说 Codex 把不认识的档位悄悄丢掉了，会话按普通速度在跑。后来把这个会话关掉，换成 priority 重新开了一个。

## 范围

没有摘录时的最高分要不要从 50 降到 40，留给我来定，因为提示词里这两种规则都写了，而且一改，以前的总分也会跟着变。把服务器搬近一点或者加 CDN，能缩短建立连接的那约 370 ms，但这要动网络的布局，所以没放进这一轮。线上也没有用语言模型重新打分，因为评分细则和提示词都没改。

## 经验

报告文件有了内容，还不能说明报告写完了。这次等报告的脚本有两次把没写完的报告当成写完了，以后我会等终端空闲了、报告里也有了收尾的标题，再开始审。

给工具传了新的开关或档位，要看一眼跑着的会话实际用的是什么。Codex 碰到不认识的档位，只出一条警告就把它丢掉，按普通速度跑了（[[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]）。

数据库迁移的时候，如果有标志是从别的数据算出来的，以后每次打开数据库都要重新算一遍，这样就算回滚过，也不会留下过期的值。如果查询里指定了索引名，跑之前要先核对索引的定义，不对就修好。

请独立的审查员来看的时候，要直接问每个提交是修 bug 还是改规则，凡是改了老测试预期值的地方都要核对。

把几个并行分支的提交逐个合到一起之前，先比一比补丁。同一个补丁在两个分支上算出来的 id 是一样的，所以重复的可以跳过：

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
