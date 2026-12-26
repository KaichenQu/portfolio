---
type: moc
tags: [moc, debug, design, method]
---
# 调试与设计方法

共 43 篇，收的都是能复用、不绑在某次事故上的做法。其他索引按专题串案例，这里只串方法。

![调试缩小可疑范围，验证对照相同证据，设计将规则放到负责它的边界。](../Diagrams/debugging-and-design-method.mechanism-groups.svg)

## 范围收窄

- [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]：把嫌疑范围一再对半切，直到只剩 1 处改动。
- [[zh/Techniques/locating-regressions-with-git-bisect|locating-regressions-with-git-bisect]]：同一套办法，用在 commit 历史上。
- [[zh/Techniques/comment-bisection-to-locate-a-crash|comment-bisection-to-locate-a-crash]]：同一套办法，用在单个文件里。
- [[zh/Glossary/bisect|bisect]]

## 修复前后验证

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]：先看现象，再提假设、找证据，每次只改 1 处。
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]：复现不出来，修复就全靠猜。
- [[zh/Techniques/baseline-diff-verification-on-a-red-baseline|baseline-diff-verification-on-a-red-baseline]]：基线本来就有失败时，每个 commit 后都对照退出状态和失败清单。
- [[zh/Techniques/read-the-last-stack-trace-line-first|read-the-last-stack-trace-line-first]]：先看离故障最近的栈帧，不是最顶上的那帧。
- [[zh/Techniques/widen-the-race-window-to-reproduce-a-timing-bug|widen-the-race-window-to-reproduce-a-timing-bug]]：在两次加锁之间 sleep，导出 `pg_locks`，强制测试在基线分支上也跑一遍。
- [[zh/Agents/pick-pre-push-tests-by-what-reads-the-changed-rule|pick-pre-push-tests-by-what-reads-the-changed-rule]]：在测试里搜改动规则匹配的登记表、id 和 fixture 文件；按文件名挑，失败的两个文件都漏了。
- [[zh/Cases/Debug/2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests|2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests]]：pre-push 关卡只在 CPU 有负载时失败：`beforeAll` 里的懒加载预取算进 `hookTimeout`，真实请求在 teardown 后才落地
- [[zh/Techniques/vitest-flakes-under-cpu-load|vitest-flakes-under-cpu-load]]：用 busy loop 复现，再给可疑阶段加仪表，而不是调大超时
- [[zh/Glossary/repro|repro]] · [[zh/Glossary/RCA|RCA]]
- [[zh/Agents/measure-alternating-pairs-before-calling-a-regression|measure-alternating-pairs-before-calling-a-regression]]：说变慢了之前，两边交替多测几次。

## 显性失败

- [[zh/Techniques/log-placement|log-placement]]：日志打在边界和分支判断处，不用逐行都记。
- [[zh/Cases/Debug/2026-10-16-requested-values-empty-after-pair-translation|2026-10-16-requested-values-empty-after-pair-translation]]：两条平移指令一模一样，只取单条匹配的解析返回 `requested = null`，偏差检查直接跳过。
- [[zh/Cases/Debug/2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed|2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]：共享规则按抄进另一张表的 digest 认文件，每个新任务绑定的文件都被判成「私有」，不报错。
- [[zh/Agents/digest-keyed-rules-go-stale-when-the-file-bytes-change|digest-keyed-rules-go-stale-when-the-file-bytes-change]]：digest 查找只会查不到；要用入口实际发出的身份来测。

## 设计取舍

- [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]]：边界跟着变更频率和归属走。
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]：只做眼下真用得上的。
- [[zh/Cases/Design/2026-10-15-structure-run-parallelism-capacity|2026-10-15-structure-run-parallelism-capacity]]：首次使用时把资源池容量存了下来，后面改 N 就报 `EXECUTION_RESOURCE_CONFIG_CHANGED`。加了 `set-capacity` CLI，还有许可占着就拒改，`runs_ahead` 按 N 个 slot 算。
- [[zh/Cases/Design/2026-10-24-yahoo-request-budget-and-daily-bar-store|2026-10-24-yahoo-request-budget-and-daily-bar-store]]：靠按时段批处理、Redis 存 180 个 symbol 的日线、约定公开缓存 key，把每天行情请求从约 21,600 压到约 1,250。
- [[zh/Cases/Design/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync|2026-11-09-publishing-a-private-notebook-with-redaction-at-sync]]：复制时脱敏，先合并命中范围再遮盖，拿输出的 10 种视图兜底检查，词级和叙事级敏感内容分开处理。
- [[zh/Cases/Design/2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits|2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]]：把 368 ms 建连底噪从应用耗时里拆出来，对跑新旧代码核对 4,880 组接口与搜索输出，靠改写的测试断言揪出借修 bug 改规则的提交。
- [[zh/Agents/sqlite-migrations-must-survive-rollback-and-index-drift|sqlite-migrations-must-survive-rollback-and-index-drift]]：SQLite 派生迁移标志每次开库都刷新，带 `INDEXED BY` 的索引对照 `sqlite_schema` 自动删建。
- [[zh/Cases/Design/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor|2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor]]：跨看板状态保持单会话、按阶段拆分按需规则文件，并用受 guard 约束的只读子代理替代即将弃用的内置 advisor。
- [[zh/Cases/Design/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract|2026-12-25-blog-redesign-built-by-three-agents-on-one-contract]]：真实浏览器调研、三套可交互 HTML 样稿、代码化确定性 SVG 生成，以及 96 个文件前端改版上的红基线比对验证。
- [[zh/Cases/Design/2026-12-25-rewriting-seventy-notes-so-a-newcomer-can-follow-them|2026-12-25-rewriting-seventy-notes-so-a-newcomer-can-follow-them]]：脚本查不出语气分量的变化，要靠逐句对照；评文字要换一个模型。

## 跨请求的先查后做

- [[zh/Agents/check-then-delete-needs-the-writers-lock|check-then-delete-needs-the-writers-lock]]：HEAD 和 DELETE 两个请求全程持有写入方的锁。

## 收敛的审查

改写过的代码交给开放式审查，每轮都有新问题；固定的条件清单才能收尾。

- [[zh/Techniques/triage-review-findings-then-recheck-a-closed-list|triage-review-findings-then-recheck-a-closed-list]]：分成现在修、后续修、写明风险后接受，复查只看清单上的条目。
- [[zh/Agents/test-fixture-must-not-suppress-the-path-under-test|test-fixture-must-not-suppress-the-path-under-test]]：让后台工作安静的夹具，也把藏在里面的竞态一起藏了。
- [[zh/Agents/look-up-prior-art-before-designing-job-recovery|look-up-prior-art-before-designing-job-recovery]]：同一机制反复冒竞态时，先查成熟设计再修下一轮。
- [[zh/Cases/Design/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue|2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]：上面三条的来源案例。

## 多步流程恢复

- [[zh/Cases/Design/2026-11-04-structure-assistant-submit-recovery-and-abandon|2026-11-04-structure-assistant-submit-recovery-and-abandon]]：冻结快照、先把 id 存下来、放弃前查服务端，重试就不会多建出第二个对象。
- [[zh/Techniques/persist-id-before-next-step|persist-id-before-next-step]]：客户端手里留的 id，框住了服务端最多可能持有什么。
- [[zh/Cases/Design/2026-10-24-plaid-item-removal-retry-after-verification|2026-10-24-plaid-item-removal-retry-after-verification]]：删除成功前留着 access token；孤儿队列试 3 次，碰上永久 4xx 直接放弃，每轮审查都找出上一版修法的漏洞。

## 资源池死锁

- [[zh/Cases/Debug/2026-11-05-requests-hang-then-fail-in-500-batches|2026-11-05-requests-hang-then-fail-in-500-batches]]：同步路由在 teardown 里归还连接，teardown 又需要 worker 线程；突发请求把线程池和连接池一起锁死，直到 `pool_timeout`。

## 相反的加锁顺序

- [[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]：downgrade 和 dispatcher 2.0 s 的 tick 以相反顺序锁两张表；只有在慢 CI 上，测试才活得过第一轮 tick。
- [[zh/Agents/stop-background-loops-before-migrating-under-a-live-test-app|stop-background-loops-before-migrating-under-a-live-test-app]]：测试跑 DDL 前先停掉应用的循环；在 CI 里怪改动之前，先把 relation OID 对上表名。
