---
type: case-design
date: 2026-12-20
tags: [design, multi-agent, claude-code, context-engineering, hooks, dotfiles, chezmoi]
aliases: [省 token, 难题问 Fable, 顾问子代理, 按任务大小选模型, 派发规则拆分]
status: solved
publish: true
---
# 按看板状态拆分代理阶段规则与 Fable 顾问模式

我的编码代理都按同一套全局规则干活，2026-12-20 我让代理把这套规则重构了一遍，想在不降质量的前提下少花 token。费 token 的地方有两处。第一处是主控，也就是负责整个 issue 的主会话，bot 启动的每个主控从头到尾都用 Fable，而 Fable 的额度最紧。第二处是派活的规则，不管走到哪一步，只要用到它，就得把 42,847 字节的规则文件整篇读进来。

现在每个 issue 还是只开一个会话，不过看板上的状态会标明走到了哪一步，每一步只读这一步要用的规则。中小任务用 Sonnet 或 Opus 做主控，只在要做决定或者卡住的时候去问 Fable，大任务照旧用 Fable。省下多少是按文件大小和模型单价估的，还没有实测。合并之前，审查查出 1 处上线顺序的问题和 6 个缺陷，全部修完才合。

![一个 issue 走完五个看板状态都在同一个会话里，每一步只读自己的规则，小改动跳过调研，不跑 Fable 的主控可以向 Fable 提问。](../../Diagrams/2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor.stage-flow.svg)

## 做法

1. 看板状态只标明走到哪一步，不会启动任何东西。
2. bot 读 issue 的内容，判断任务的规模，再按规模决定用哪个模型。
3. 调研的结论控制在两页以内，还要摘原话当证据。谁要拿它做决定，得先抽查两三条引用，因为模型再强，要是只看了摘要，也等于没读过那些文件就开始推理。
4. 要问 Fable，就启动只读的顾问子代理。它看不到主控之前的对话，所以提问里必须写齐三段：问题、文件、原话证据。有个守卫脚本会在工具调用前检查，缺一段就拦下。同一个会话问超过三次，说明这个 issue 本来就该算大任务，所以从第四次起守卫会提醒。

| 阶段 | 状态 | 谁来做 |
| --- | --- | --- |
| 定规模、启动 | `todo` | 负责启动主控的 bot |
| 调研 | `research` | Sonnet 读代码 |
| 实现 | `in_progress` | 每处改动只有一个人写 |
| 审查 | `in_review` | 另一个代理会话，上下文是全新的 |
| 合并、清理 | `done` | 先是会话，然后是 bot |

| 规模 | 范围 | 主控 | 调研 |
| --- | --- | --- | --- |
| 小 | 小修或者纯文档 | Sonnet | 跳过 |
| 中 | 一个仓库里的一个 PR，改动约 400 行以内；拿不准时默认这一档 | Opus | 要做 |
| 大 | 不止一个 PR 或仓库，涉及契约、迁移、数据模型或架构决策，或者有 3 个及以上并行的 worker | 额度够就用 Fable，否则 Opus | 要做 |

新加的调研状态在线上试过。试的那个 issue 已经有 4 次代理运行的记录，用只改状态、不启动代理的选项把它切到调研再切回来，约 7 分半以后再查，还是 4 次，说明这样切不会启动代理。

## 结果

| 加载什么 | 改动前 | 改动后 |
| --- | --- | --- |
| 每个会话都加载的 | 24,207 B | 25,477 B |
| 用到派活规则的那一步 | 42,847 B | 2,580 B 的索引，加上这一步自己的文件，2,300 B 到 15,547 B |

每个会话都加载的那部分，因为多了阶段表，涨了 1,270 字节。不过只做调研或清理的那几步，现在要读的不到 5.3 KB，以前要读 42.8 KB。

## 选型

| | 每个状态起一个代理 | Claude Code 自带的顾问 | 单会话加受约束的顾问（选定） |
| --- | --- | --- | --- |
| 做法 | 规划、实现、审查各一个代理，由状态触发 | 主控跑 Sonnet 或 Opus，遇到难处由内置命令升级给强模型 | 主控自己改状态，有问题去问只读的 Fable 子代理 |
| 好处 | 提示词互相隔离，也不用照看长会话 | 不用写子代理，也不用写 hook | 上下文保得住，看板上看得到阶段，顾问只在带原话证据的明确问题上用 Fable |
| 代价 | 每次交接都丢上下文，新子代理的第一条请求平均约 67k tokens，一个 issue 要付三四次 | 已经弃用，订阅版 2027-01-05 关闭；每次调用都不走缓存重读整段对话，次数也没有上限 | 多了规模检查和新状态，守卫还得跟 bot 自己的说明保持同步 |

我选了第三种。用顾问这个思路，外部的依据是 Anthropic 的文章，他们实测 Sonnet 配上 Opus 当顾问，在 SWE-bench Multilingual 上高了 2.7 分，成本低了 11.9%。至于按阶段拆开跟不拆比，实际能差多少，网上没查到实测，所以这部分能省多少，只能从文件变小和模型之间的差价来估。

我没有设试用期，直接上线，好不好用看接下来几个 issue 的效果再判断。

## 审查发现

审查交给 Opus 子代理，分两轮读了 7 个提交里的前 4 个，查出来的问题都是这次改动自己带进去的。其中六处是：

1. 守卫先上线了，配套的流程却还没改好。没做过规模检查就启动 Fable，守卫会直接拒绝，可是 bot 的启动说明放在仓库外面，当时干活的 worker 改不到。后来写好了替换文本，让 bot 先换上，拒绝提示里也直接写明了该跑哪条命令。
2. 定规模的命令原来是先存结果再打印。可在命令沙箱里，存结果的目录不能写，命令就崩了，什么都没打印出来，连小任务也一样。现在改成先打印。
3. Fable 批准一次，15 分钟之内想启动多少次都行。现在启动一次，这次批准就作废。
4. 有条规则允许的事，守卫却不让做。规则说每个主控都能启动 Opus 子代理，可守卫不让子代理的档位高过上级，所以 Sonnet 主控一启动 Opus，守卫就会拦下。以前主控全用 Fable，这句话才没惹出问题。
5. 规模表写着，由主控再启动的主控也按这张表选模型，可是只有 bot 能启动 Fable。所以这种主控接到大任务，现在改用 Opus。
6. 顾问答完以后再接着追问，三段检查和次数统计都管不到，因为守卫只检查新启动的顾问。这个限制还在，写进了规则里，想追问就得重新提一次问题。

第二轮还拿替换文本跟 bot 真实的文件对了一遍，发现有几处照着贴会把行拼乱，另外还有两处旧规则没清掉，这些都在合并前修好了。

## 经验

守卫要是按模型档位放行，那么谁用什么模型一改，哪些旧规则还能用也会跟着变。下次再改会话的档位，我会拿所有规则跟守卫重新核对一遍。守卫要是加了新要求，也要跟需要满足它的调用方一起改好、一起上线。

命令要是既打印结果又存状态，就先打印，因为在沙箱里调用它的一方可能只要打印出来的答案，而存状态的地方可能是只读的。这次顺序反了，结果连小任务都拿不到答案。

## 参考

- 7 个提交：https://github.com/KaichenQu/dotfiles/compare/691f03c...327fa84
- 顾问模式的实测（2026-04-09）：https://claude.com/blog/the-advisor-strategy
- 自带顾问的弃用说明（2026-12-20 查阅）：https://code.claude.com/docs/en/advisor.md
- 拆开的规则：`delegation-details/SKILL.md`；阶段表在 `rules/delegation.md`
- 定规模的命令：`seats.py controller --size`；守卫：`delegate_guard.py`；顾问：`~/.claude/agents/advisor.md`
- 只改状态、不启动代理：`multica issue status <id> research --no-start`

## 相关

- [[zh/Cases/Design/2026-07-25-trimming-claude-md-and-splitting-agents-index|上下文工程下的 CLAUDE.md 精简与 AGENTS.md 入口拆分]]
- [[zh/Agents/rule-and-guard-changes-recheck-callers|规则与 guard 变更要回查调用方]]
- [[zh/Agents/print-result-before-writing-sandboxed-state|先输出结果再写沙箱可能拦住的状态文件]]
- [[zh/Agents/widening-a-hook-matcher-revisits-every-rule|扩大 hook matcher 会改变每条旧规则的含义]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|先验证 hook 真能触发，再信任它]]
- [[zh/Agents/npm-ci-eperm-inside-the-command-sandbox|命令沙箱里给 npm 指到 $TMPDIR 下的缓存]]
- [[zh/Techniques/triage-review-findings-then-recheck-a-closed-list|审查意见先分流，再按封闭清单复查]]
- [[zh/Techniques/drawing-module-boundaries|模块边界]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|YAGNI 与当前需求]]
- [[zh/Glossary/PR|PR]] · [[zh/Glossary/chezmoi|chezmoi]] · [[zh/Glossary/worktree|worktree]]
