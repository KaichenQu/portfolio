---
type: case-design
date: 2026-07-25
tags: [design, infra, claude-code, context-engineering]
aliases: [CLAUDE.md 瘦身, 上下文占用太多, 删重复的提示词, AGENTS.md 拆索引, 导入文件不省上下文]
status: solved
---
# 上下文工程下的 CLAUDE.md 精简与 AGENTS.md 入口拆分

Claude Code 每开一个会话，都会先加载 CLAUDE.md 这份指令文件，里面写的每一行都占模型的上下文。我想精简自己这份，是因为读了 Anthropic 2026-07-24 的文章 [The new rules of context engineering for Claude 5 generation models](https://claude.com/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models)。文章说，给高档模型用的 Claude Code 系统提示词删掉了 80% 以上，也没测出模型表现变差。

我没有照着这个数字删，因为它说的是 Claude Code 自己的提示词，跟用户写的文件是两回事。我只删了 4 项跟 Claude Code 自带提示重复的内容，又把只在这个笔记库里用得上的说明移出了全局加载，每个会话加载的内容从 183 行降到 150 行。中间差点弄丢一套工作流，因为它只写在一个地方，所以我先把它搬到新位置，才动别的。

## 起点

我量了一下每个会话加载多少，一共 11 KB：

| 文件 | 行数 |
| --- | --- |
| 我的 CLAUDE.md | 90 |
| RTK.md，由 CLAUDE.md 导入 | 27 |
| 这个笔记库的 AGENTS.md，由 CLAUDE.md 导入 | 66 |
| 合计 | 183 |

光拆文件省不了上下文，因为官方文档写明了，导入的文件启动时也会全部进上下文。

怎么改有两条限制。一是官方建议每份 CLAUDE.md 不超过 200 行，这几个文件都没超，按这个标准本来就不算长。二是 AGENTS.md 是我特意留的入口，Cursor、Codex 和 Copilot 都按约定读这个文件名，所以不能为了省上下文就把它去掉。

## 选型

| | 做法 | 好处 | 代价 |
| --- | --- | --- | --- |
| A | 一刀切删 80%，压到约 30 行 | 省得最多 | 会删掉官方建议保留的内容 |
| B | 只删 Claude Code 自带提示已经覆盖的 | 有据可依，不会误伤 | 省得不多 |
| C（选定） | 在 B 之外，把不是全局要用的内容移出全局导入 | 去掉 27 行在 95% 的会话里都是噪音的内容 | 要动笔记库的结构 |

我动手前查了文档，才把 A 否掉。我有 8 条规则是让模型回答别啰嗦的，正好就是 Anthropic 给 Opus 5 推荐的做法。它的提示词指南说，把 effort 这个设置调低，能让模型少想一些，但不保证回答会变短，要控制长度得在提示词里明说。所以删掉这些规则只会适得其反。代码风格里还有两条，不为不可能的情况写错误处理、不为一次性操作做抽象，跟 Fable 5 迁移指南推荐的提示词几乎一字不差，所以也留下了。

B 省的行数不多，但还有别的好处，因为官方文档说，指令重复或者互相冲突，模型就更不听话。

C 还处理了 AGENTS.md 的 66 行。前 27 行讲这个笔记库是什么、怎么用，只有在库里干活才用得上。后 39 行是 8 条踩坑教训的索引，在哪里都用得上。导入的时候只能导整个文件，不能只导一半，所以要去掉那 27 行就得拆文件。

## 结果

CLAUDE.md 里删了 4 项，每项在别的地方都有对应的内容：

| 删掉的 | 已经有的 |
| --- | --- |
| 前一天刚加的 6 行，讲什么时候该派子代理 | Claude Code 里有三处意思相同的指令 |
| `Don't add comments... to code I didn't change` | 自带规则要求注释密度跟周围代码一致 |
| `Don't add features beyond what was asked` | 自带提示里有一整段讲怎么交付 |
| 这个笔记库的写作约定 | 写笔记的命令里有，逐字相同 |

还有一项改写后留下了。原来写的是不要加「再检查一遍」这类指令，现在改成看到这类指令就删掉，因为 Opus 5 指南说的就是把它们删掉，再加新的禁令，方向就反了。

AGENTS.md 拆成了两份。使用说明还用原来的文件名，继续给别的工具当入口。教训的索引搬走了，跟教训文件放在一起。这两份里，现在只有索引会在每个会话里加载。

```mermaid
flowchart LR
    subgraph before["拆分前"]
        A1["AGENTS.md，66 行<br/>vault 指南和索引"] -->|@ 导入，常驻| A2[每个会话]
    end
    subgraph after["拆分后"]
        B1["AGENTS.md，31 行<br/>仅 vault 指南<br/>跨工具入口保留"] -.按需读取.-> B3[人和其他 AI 工具]
        B2["Agents/INDEX.md，47 行<br/>仅 8 项经验"] -->|@ 导入，常驻| B4[每个会话]
        B1 -->|链接| B2
    end
```

## 只有一份的内容

我原来打算直接把 AGENTS.md 从导入里拿掉。动手前先扫了一眼写笔记的命令，发现它的步骤里根本没提放教训的目录。「写完案例再提炼教训」这套工作流只写在 AGENTS.md 里，而且正好在以后不再加载的那一半里。

要是照原计划改，不会报任何错，只是那个目录里以后再也不会有新文件，可能几周都没人发现。

所以我把顺序调了过来，先把工作流写进那条命令，作为第 7 步，再改导入。它本来也该写在那里，因为讲的就是写完笔记以后要做的事，官方文档也说多步骤的流程应该搬进 skill。改完检查了一遍，8 条教训从索引都能点到。

## 没动的地方

- 教训的摘要没有压短，每条还是 3 到 5 行，因为读完摘要就知道教训是什么了，不用再点开文件。要是只剩标题，根本看不出这个文件值得点开。
- 没在笔记库里另建 CLAUDE.md。绝大多数笔记是在别的项目的会话里写的，那些会话根本加载不到它。
- 没用按文件路径加载的规则。8 条教训里只有 5 条能对应到路径，另外 3 条是按话题触发的，所以为了省几百 token 引入一套新机制不划算。

## 经验

调整文件结构之前，先查要搬的内容在别处还有没有。只写在一个地方的东西要是搬错了，丢了也不会有任何提示。这次删的 4 项里有 3 项，是先在别处找到逐字相同的内容才删的。提炼教训的那套工作流只有一份，靠动手前多读了一个文件才没丢。规则记在[[zh/Agents/trimming-config-files-needs-a-sole-copy-check|精简配置前先查孤本]]里。

用官方的数字之前，先看清它说的是什么。80% 说的是 Claude Code 自己的系统提示词，200 行说的是用户的 CLAUDE.md，搞混了就会删错。所以我读文档的时候，会顺带看它是哪天发布的、数字说的是什么东西。

重复的指令要删掉，除了省 token，模型也会更听话。「别随便派子代理」换着说法写三遍，模型不会因此更听话，反而更容易忽略别的指令。

## 参考

- Opus 5 的提示词指南：`prompting-claude-opus-5`
- 涉及的文件：`~/.claude/CLAUDE.md`、`RTK.md`、`AGENTS.md`（拆分后 31 行）、`Agents/INDEX.md`（47 行）
- 写笔记的命令：`/devlog`
- 没采用的做法：只写一行 `@AGENTS.md` 的 `DevLog/CLAUDE.md`，以及带 `paths` frontmatter 的 `~/.claude/rules/`

## 相关

- [[zh/Cases/Debug/2026-07-25-subagents-disabled-by-stale-subscription-cache|2026-07-25-subagents-disabled-by-stale-subscription-cache]]
- [[zh/Agents/trimming-config-files-needs-a-sole-copy-check|trimming-config-files-needs-a-sole-copy-check]]
- [[zh/Cases/Design/2026-07-07-unifying-dual-account-claude-config|2026-07-07-unifying-dual-account-claude-config]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]]
