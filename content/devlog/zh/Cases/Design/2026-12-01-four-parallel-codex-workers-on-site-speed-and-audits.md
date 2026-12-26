---
type: case-design
date: 2026-12-01
tags: [design, multi-agent, performance, sqlite, frontend, review, git]
aliases: [网页打开太慢, Codex 多开并行, 数据库加索引, 报告没写完就触发, 快速档没生效]
status: solved
publish: true
---
# 四个并行 Codex 提速内部招聘站点与规则审查

`resume-check` 是内部招聘工具，FastAPI 后端加 React [[zh/Glossary/SPA|SPA]]，底下只挂单个 SQLite 文件，跑在 Caddy 后面的 2 vCPU / 2 GB 主机上。我发现站点打开慢，就让人查首屏耗时，顺带审一下评分规则和其它隐患，中途又加了简历存储和索引审计，做完直接合并上线。干活的是四个并行的 Codex（`gpt-6.2-astra`）会话，各占一个独立的 [[zh/Glossary/worktree|worktree]]，也就是从同一个仓库拉出来的工作目录，首轮交了 75 个提交，四份独立的只读审查撤回 3 个、重做 2 个，还留下一些跟进项。最后线性 `cherry-pick`（把提交一个个摘进当前分支），95 个提交（`0f20588..6435822`，91 个文件，+5,141 / -1,366；pytest 从 329 涨到 469）合进 `main` 上线了。

慢的原因有好几处，比如接口把每条检查项的原文摘录一起返回，没登录的访客在查会话之前就下完了登录后应用的代码。改完之后限速下六个页面的可用绘制耗时全降了，人才库匹配页从 3,945 降到 1,727 ms，岗位页从 2,851 降到 1,533 ms，登录页从 1,589 降到 814 ms。不过线上用 `curl` 测，555 ms 的首字节耗时里有 368 ms 花在 TCP 建连和 TLS 握手上，这部分改应用代码省不掉。协作流程上也踩了两个坑，拿 `[ -s <report> ]` 守着等报告，两次在草稿阶段就误触发了，`-c service_tier=ultrafast` 则悄悄退回了普通速度。

![四个并行 Codex 工作树产出 75 个首轮提交，经四份独立只读审查与一次线性 cherry-pick 集成，最终 95 个提交合入 main。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.workflow-split.svg)

## 背景与约束

动手前我定了三条硬约束，用 Codex 的 `astra` 开子代理干活，先查清 Codex 有没有「ultra fast」档位，做完直接合并部署，不用再问。

| 项目 | 内容 |
| --- | --- |
| 技术栈 | FastAPI + React [[zh/Glossary/SPA|SPA]]，单 SQLite 文件，Caddy 反代，2 vCPU / 2 GB 主机 |
| 回放样本 | 本地副本，730 份带记录的简历，4 个开放岗位 |
| 浏览器限速 | [[zh/Glossary/Playwright|Playwright]] Chromium，4 倍 CPU 降速，100 ms 延迟，400 kB/s 下行 |
| 工作树分工 | 按文件归属拆四路：评分规则、服务端提速加索引、前端提速、正确性排查 |
| 审查关 | 每个分支配独立只读审查员（换另一模型） |
| 集成方式 | 线性 cherry-pick 合到单分支，0 个合并提交 |

## 启动与弯路

### `astra` 与 `ultrafast` 档位

`which astra` 返回 `astra not found`，搜了 `~/.codex/AGENTS.md` 和 `~/.codex/models_cache.json` 才确认它是模型代号 `gpt-6.2-astra`。

`codex features list` 里明明列着 `fast_mode stable true` 和 `ultrafast_mode stable true`，可查当天刚拉下来的 `~/.codex/models_cache.json`，所有模型都只列了 `priority` 档位（Fast，2 倍速、用量更高）：

```bash
jq -r '.models[] | "\(.slug) tiers=\([.service_tiers[]?.id]|join(","))"' ~/.codex/models_cache.json
```

扫了一遍 Codex 二进制里的字符串，看到 Ultrafast 指向的是 API 文档（[[zh/Techniques/dump-then-grep-strings-from-binaries|二进制字符串的导出与搜索]]）。最后直接拉起一个会话实测才算有了定论：

```bash
codex -m gpt-6.2-astra -c model_reasoning_effort=high -c service_tier=ultrafast ...
```

状态栏只显示 `GPT-6.2-Astra high` 和 `⚠ 1 warning`，换成 `-c service_tier=priority` 显示的是 `GPT-6.2-Astra high fast`。也就是说不认识的档位被 Codex 悄悄丢掉了，会话按普通速度跑（[[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]）。这个会话关掉重起，后面四路全用 `priority`。

### 分支拆分与子代理

起初只拉起一个 Codex 扛三块活。后来我要求多开几个并行，于是按文件归属建了三个子 worktree（[[zh/Techniques/parallel-claude-code-sessions-with-git-worktrees|git worktree 中并行的 Claude Code 会话]]）。第一路中途收到消息，收窄到只管评分规则，另外三路分别接服务端提速（后来补上了存储和索引审计）、前端提速和正确性排查。

之后我又插了一次话，让主会话把读代码、压测、改文件和跑测试交给子代理（`sol` / `luna`），别全堆在 `astra` 的 fast 档上跑。每路主终端都收到了这条指令并照办。

### 报告守候的两次误触发

起初主控用下面这个后台循环等各路交报告：

```bash
until [ -s "$R" ]; do sleep 30; done; sleep 20
```

结果这个循环两次都在 worker 还没跑完的时候就触发了。正确性排查的报告里还留着 14 处没填的占位符（`COMMIT_TABLE`、`VERIFICATION_TABLE`、`SUPERLINE` 等），前端提速的报告才写了 29 行就触发了，完整版有 169 行。后来换成同时看两个条件，一是隔 45 秒连查两次终端都不带 `esc to interrupt`，二是报告里出现指定的收尾标题：

```bash
idle=0
until [ $idle -ge 2 ] && grep -q "Round 2" "$R"; do
  sleep 45
  if orca terminal read --terminal "$h" --limit 12 --json \
    | jq -r '.result.terminal.tail[]' | grep -q "esc to interrupt"; then
    idle=0
  else
    idle=$((idle+1))
  fi
done
```

教训记在 [[zh/Agents/watch-worker-idle-and-marker-not-file-size|守候子代理报告要看终端空闲与结束标记]]。

## 站点变慢的原因

### 服务端与前端瓶颈

在 730 份简历、4 个开放岗位的本地副本上逐项复测：

| 原因 | 优化前 | 优化后 |
| --- | --- | --- |
| `GET /api/jds/{id}/candidates` 返回每条检查项的原文摘录 | 1,375,595 B JSON，129,821 B gzip，热中位数 52.3 ms | `view=summary`：148,722 B JSON，10,951 B gzip，12.0 ms |
| `GET /api/jds/{id}/pool` 同样带全量摘录 | 3,712,690 B JSON，219,862 B gzip，136.3 ms | 436,886 B JSON，25,381 B gzip，31.3 ms |
| `GET /api/review` 逐条查重复简历的原件 | 29 条 SQL，34.5 ms | 5 条 SQL，8.3 ms |
| `GET /api/storage` 对每份原件 `stat` 三次并扫完整张 FTS 表 | 80.1 ms | 22.4 ms |
| 每个页面都调的 `GET /api/status` 读简历大字段页判归档 | 3.2 ms | 0.5 ms（覆盖索引） |
| 未登录访客查会话前先下完已登录应用的代码 | 339,140 B，17 个请求，139.3 ms 脚本执行 | 154,561 B，9 个请求，40.6 ms |
| 路由代码拖慢首个数据请求（首页 / 岗位页 / 简历页） | 1,486 / 1,494 / 1,529 ms 才发出 | 764 / 762 / 756 ms |
| 图表库卡住路由模块加载 | 首页表格 1,898 ms 绘出 | 1,248 ms |
| 630 行列表每行挂载两个 tooltip 触发器 | 1,260 个触发器，切标签耗 957 ms JS | 64 个触发器，366 ms |
| 简历详情页为算均分下载整份同岗位名单 | 2 个请求，88,553 B | 1 个请求，2,324 B |

![服务端六项查询热请求中位数均大幅下降，岗位人才库匹配接口从 136.3 ms 降至 31.3 ms，670 命中全文片段查询从 106.1 ms 降至 6.3 ms。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.api-latency-before-after.svg)

在 [[zh/Glossary/Playwright|Playwright]] Chromium 限速配置（4 倍 CPU 降速、100 ms 延迟、400 kB/s 下行）下，六个页面可用绘制耗时全降了：

| 页面 | 优化前（ms） | 优化后（ms） | 降幅 |
| --- | ---: | ---: | ---: |
| 人才库匹配页 | 3,945 | 1,727 | -56% |
| 岗位页 | 2,851 | 1,533 | -46% |
| 简历详情 | 1,951 | 1,201 | -38% |
| 首页 | 1,898 | 1,248 | -34% |
| 人才库 | 1,683 | 1,335 | -21% |
| 登录页 | 1,589 | 814 | -49% |

![限速 Chromium 下六个页面的首屏可用耗时全部下降，人才库匹配页从 3,945 ms 降到 1,727 ms，岗位页从 2,851 ms 降到 1,533 ms。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.page-load-before-after.svg)

### 代码改不动的网络底噪

从我的 Mac 上 `curl` 线上的登录壳页面（844 B），`TTFB` 也就是首字节耗时是 555 ms：

```text
login 200 844B ttfb=0.554808s connect=0.184111s tls=0.368013s
```

单次 `RTT`，就是网络往返一趟的时间，约 185 ms，TCP 建连 184 ms 加上 TLS 握手 184 ms（累计 368 ms），请求还没到服务端就已经花掉了约 370 ms。改代码只能砍后面的耗时，前面这两趟往返砍不动（[[zh/Cheatsheets/process-network|进程、端口与网络速查表]]）。

![线上入口 844 字节首字节耗时 555 ms：TCP 建连 184 ms、TLS 握手 184 ms、服务端处理与回传 187 ms。](../../Diagrams/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits.ttfb-breakdown.svg)

## SQLite 索引与全文片段

`src/resume_check/store.py` 原有 7 个索引。服务端分支对 89 个 SQL 调用点、2,502 组调用点与语句模板跑了 `EXPLAIN QUERY PLAN`，在 `SqliteStore._migrate`（`src/resume_check/store.py:166-188`）补了 5 个索引，730 行副本上合占 172,032 B：

| 新增索引 | 类型 | 用途 |
| --- | --- | --- |
| `idx_jd_matches_summary` | 覆盖索引 | 分组统计岗位匹配数，不再碰评分 JSON 页（`4444383`） |
| `idx_resumes_status_jd_position` | 覆盖索引 | 给每页都调的 `/api/status` 算归档计数，避开简历大字段（`a3c7235`） |
| `idx_resumes_talent_received` | 部分索引 | 按 `(received_at DESC, id DESC)` 排可见人才库（`0fa8f2e`） |
| `idx_resumes_unmatched_position_received` | 表达式部分索引 | 索引 `COALESCE(position, '')`，加速未匹配岗位分组（`985d1d7`） |
| `idx_resumes_raw_expiry` | 部分索引 | 直接筛出到期原件候选，免扫全表（`c67ce34`） |

旧索引一条没删。手机号和邮箱索引在老导入样本上没命中过，但身份键一旦填满，查询就会用上它们。

SQLite 的全文检索 `FTS` 这边，原来对每条命中都算一次 `snippet()`，分页时再扔掉大半（`src/resume_check/search.py:263-269`）。改成先排好 id 取当页、只给要返回的那页算片段之后，670 条命中的短语搜索从 106.1 ms 掉到了 6.3 ms（`0fa8f2e`）。

## 独立审查拦下的问题

四路代码分别交给换了另一个模型的只读审查员过目，只问核心一句：「这是修 bug，还是借修 bug 之名改规则？」首轮 75 个源提交里，审查撤回了 3 个、重做了 2 个，又挖出两处 SQLite 迁移隐患和五项跟进修复。

| 分支 | 审查发现 | 处理结果 |
| --- | --- | --- |
| 评分（`314eed7`） | 把 `/` 切开的后半段拿去配派生简称，把「北京联合大学/北京」从 60 分抬成「北京大学」100 分（老代码已有同病，把「中国地质大学/北京」算成北京大学 100） | 撤回（`1f2b450`）后重做（`00b1e72`，`src/resume_check/schools.py`）：分段只认全名或显式别名，「中国地质大学/北京」现在按北京校区打 81 分 |
| 评分（`93a4150`） | 打着修 bug 的旗号把无摘录打分上限从 50 改到 40，还顺手把旧测试预期总分从 65.6 改写成 62.2；提示词同时写了「邻档取中」和「无摘录不超过 40」，这个数归 owner 定 | 撤回（`9608950`，`src/resume_check/score.py:95`）并留待 owner 决定；改写的测试断言就是露馅信号 |
| 评分（`ec2bc1d`） | 给代码里根本写不出来的「非法存储记录」加了防线 | 撤回（`3b043de`，`src/resume_check/pool.py`） |
| 评分（`ace91be`） | 改学历排序时顺手删掉了缺开始年份时的结束年份兜底 | 重做（`50e9543`，`src/resume_check/degrees.py`）：保留标签修正，恢复结束年份兜底 |
| 正确性（`2b4cce4`） | `has_pool_record` 只在新增列那次打开时回填；回滚到旧镜像写入新简历、再重新发版后，这些行标志留在 0，静默掉出人才库匹配 | 改为每次打开库在迁移事务里跑 `refresh_pool_records`（`7d98190`，`src/resume_check/store.py:324-335,576`） |
| 服务端提速 | 在两份同库副本上对跑新旧代码，比对 4,880 组输出（全量 `/api` GET、2,268 组搜索与分面组合、积压与重算集合），除库体积外完全一致；顺带指出 `INDEXED BY`（SQL 里强制指定索引名）遇到旧定义索引会报 `no query solution` | 14 个提交全部放行；集成时补 `_migrate_indexes` 对比 `sqlite_schema` 自动删建过期索引（`4d286bb`，`src/resume_check/store.py:413-423`），同步修正列表类型省掉 `display_name`（`502bed6`）并更新文档（`77ba9aa`） |
| 前端提速 | 懒加载 chunk 连续失败两次后 `RouteError` 没有重试出口；键盘焦点直接落到延迟挂载的行提示上时首次不展开 | 终轮补 2 个提交：`RouteError` 加「重新加载」按钮（`705f1d2`，`frontend/src/components/RouteView.tsx`），修复首次聚焦展开（`6435822`，`frontend/src/pages/JdPage.tsx`） |

修 bug 的提交如果改写了老测试的预期值，里面往往藏着还没人拍板的规则改动，上面那个分数上限就是这么露出来的。两处 SQLite 迁移的坑单独记进了 [[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|SQLite 迁移要扛住回滚与 INDEXED BY 定义漂移]]。

## 集成与发布

集成是以评分分支为底，把其余三路逐个线性 `cherry-pick` 进来，不留合并提交。其中两路带了同一个补丁，跑 `git show <sha> | git patch-id --stable` 得出的 patch id 一样，所以只摘入一次（[[zh/Cheatsheets/git|git 排查速查表]]）。

- 提交统计：评分 21（首轮 14 + 二轮 7）+ 服务端 14 + 前端 5（6 个去重 1 个）+ 正确性 43（首轮 41 + 二轮 2）= 分支摘入 83 个，加集成与跟进 10 个（`5a1ad7f`，89 个文件，+5,014 / -1,366）和终轮前端 2 个（`705f1d2`、`6435822`）= 95 个提交（`0f20588..6435822`，91 个文件，+5,141 / -1,366）。
- pytest 用例从 329 条增至 469 条。
- 合并前想通过 [[zh/Glossary/SSH|SSH]] 读线上配置表、拿新代码先验一遍，权限分类器以 `Unauthorized Access` 拦下了。lead 凭审查结论（新校验只拦网页端从不写入的畸形结构）直接合并，部署后立刻在服务器上跑 `resume-check rules check`，一次通过。
- 沙箱里踩到两处工具差异。后台跑 `gh run watch` 报 `tls: failed to verify certificate: x509: OSStatus -26276`，切到前台就正常了（测试 53 秒，部署 3 分 4 秒）。对线上站点跑 `curl`，明明在白名单里还是报 `CONNECT tunnel failed, response 403`，关掉沙箱才通过。
- 上线后实测 `/api/health` 返回 200。入口脚本原始 21,861 B、gzip 8,256 B，`Brotli`（比 gzip 压缩率更高的静态压缩格式）是 7,164 B（`deploy/precompress-frontend.mjs`、`src/resume_check/web/assets.py`）。发 `Range: bytes=0-1499` 返回 206 并带 `no-transform`，响应头里却还有 `content-encoding: gzip`（783 B），说明宿主机代理会对分段响应再压一次。
- 线上跑了 `resume-check rescore`（纯规则重算，不调 [[zh/Glossary/LLM|LLM]]），606 份已打分简历改了 8 行（`8 row(s) changed`）。

## 范围之外（YAGNI）

无摘录打分上限要不要从 50 降到 40，这个留给我来定，提示词两头都有依据，改了会牵动历史总分。换机房或者套 CDN 能压掉那约 370 ms 的建连耗时，但这是网络拓扑的调整，没放进这轮代码改动里（[[zh/Techniques/yagni-and-designing-for-present-requirements|YAGNI 与当前需求]]）。线上也没重跑 `resume-check rescore --llm`，评分细则和提示词没改，用不着重跑模型。

## 经验与小技巧

这次守报告两次误触发，以后等子代理交报告不能只看 `[ -s <report> ]`，还要加上终端空闲检测和完成标记（[[zh/Agents/watch-worker-idle-and-marker-not-file-size|守候子代理报告要看终端空闲与结束标记]]）。

给 CLI 传新的档位或开关之后，我会盯一下实机状态栏，因为 Codex 碰到不认识的 `service_tier=ultrafast` 只出一条警告就按普通速度跑了（[[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]）。

SQLite 迁移新加的派生标志要每次开库都刷新，回滚过也不会留下过期的值。用 `INDEXED BY` 指定的索引还要核对 `sqlite_schema` 里的原文，定义变了就删掉重建（[[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|SQLite 迁移要扛住回滚与 INDEXED BY 定义漂移]]）。

让人做独立审查的时候，直接问是修 bug 还是改规则，动到老测试预期值的 diff 要逐行核对。

几个分支线性集成时用 `git show <sha> | git patch-id --stable` 去重，跨分支的重复补丁就能稳稳跳过（[[zh/Techniques/reproduce-before-fixing-verify-after|修复前复现，修复后原样验证]]）。

## 相关笔记

- [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|PriceAction-AB 的 Quiet Desk 改版：4 个并行 agent 与实际踩坑]]
- [[zh/Cases/Design/2026-11-21-acceptance-gates-for-a-delegated-ui-redesign|委托另一组 agent 改版界面的验收关卡]]
- [[zh/Techniques/parallel-claude-code-sessions-with-git-worktrees|git worktree 中并行的 Claude Code 会话]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|磁盘上的配置与实际生效的配置]]
- [[zh/Techniques/dump-then-grep-strings-from-binaries|二进制字符串的导出与搜索]]
- [[zh/Agents/watch-worker-idle-and-marker-not-file-size|守候子代理报告要看终端空闲与结束标记]]
- [[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|SQLite 迁移要扛住回滚与 INDEXED BY 定义漂移]]
- [[zh/Cheatsheets/git|git]] · [[zh/Cheatsheets/process-network|process-network]] · [[zh/Glossary/SPA|SPA]] · [[zh/Glossary/Playwright|Playwright]] · [[zh/Glossary/worktree|worktree]] · [[zh/Glossary/PR|PR]] · [[zh/Glossary/SSH|SSH]] · [[zh/Glossary/LLM|LLM]]
