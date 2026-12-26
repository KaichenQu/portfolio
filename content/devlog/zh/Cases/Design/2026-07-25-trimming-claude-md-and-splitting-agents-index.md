---
type: case-design
date: 2026-07-25
tags: [design, infra, claude-code, context-engineering]
aliases: [CLAUDE.md 瘦身, 上下文占用太多, 删重复的提示词, AGENTS.md 拆索引, 导入文件不省上下文]
status: solved
---
# 上下文工程下的 CLAUDE.md 精简与 AGENTS.md 入口拆分

## 背景与约束

我想精简 CLAUDE.md，起因是 Anthropic 2026-07-24 的文章 [The new rules of context engineering for Claude 5 generation models](https://claude.com/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models)，里面给了个硬数字：给高档模型用的 Claude Code 系统提示词删掉 80% 以上，没测出表现下降。文中 5 项转变里有 3 项跟我本地的配置直接相关，分别是规则改判断原则、删重复内容、按需逐层披露。

最后我没照着这个数字砍，只删了跟 harness（套在模型外面、自带系统提示词的那层程序，这里就是 Claude Code）重复的 4 项，又把 `AGENTS.md` 里只在这个 vault 用得上的部分移出了全局导入。动手前差点漏掉一段只写在 `AGENTS.md` 里的工作流，先把它搬进了 `/devlog` 才改导入。

官方记忆文档给了另一条更具体的线：

> **Size: target under 200 lines per CLAUDE.md file.** Longer files consume more context and **reduce adherence**.

我量了一下，每个会话加载 183 行 / 11 KB，是 `~/.claude/CLAUDE.md` 的 90 行、`RTK.md` 的 27 行，再加 `DevLog/AGENTS.md` 的 66 行，后两份用 `@` 导入。文档明确写着导入的文件启动时会全部进上下文，所以光拆文件省不了上下文。

两项硬约束：

- 单个文件都没过 200 行，本来就没超标。博客里的「80%」说的是 Claude Code 自己的系统提示词，不是用户的 CLAUDE.md，这个数字套不过来。
- `AGENTS.md` 是我特意留的跨工具入口，Cursor、Codex 和 Copilot 按约定读这个文件名，不能为了省上下文把它拆没。

## 候选方案

### 方案 A：一刀切删 80%

这个做法是把 CLAUDE.md 压到约 30 行，只留个人语言偏好、git 格式和 DevLog 触发条件，省得最多。可它会删掉文档明确建议留着的规则。我动手前查了一遍，Response style 里那 8 条压啰嗦的规则正是 Anthropic 给 Opus 5 推荐的对策，`prompting-claude-opus-5` 原文写着：

> The effort parameter controls how much the model **thinks** rather than how much it **says**: lowering effort can reduce thinking volume without reliably shortening the visible response. To control response length, prompt for it explicitly.

这一代模型的输出长度只能靠提示词压，调 `effort` 管不了，所以删掉这些规则反而对我不利。

### 方案 B：只删跟 harness 重复的内容

这个做法是把 CLAUDE.md 跟当前系统提示词逐行对照，只删内置提示词已经覆盖的条目。它有据可依，不会误伤，而且官方文档说重复或冲突的指令会降低遵从度，所以去重省的不只是行数。缺点是减不下来多少。

### 方案 C：在 B 基础上，把非全局内容移出全局导入

这个方案在 B 之外再处理 `AGENTS.md` 的 66 行。前 27 行是 vault 说明，讲 vault 是什么、`Agents/` 干什么、经验笔记怎么写，只有进 DevLog 仓库才用得上，后 39 行是 8 条经验索引，在哪里都用得上。前 27 行在 95% 的会话里纯属噪音，挪出去是最实在的收益，代价是要动 vault 结构，因为 `@` 导入只能整份导，不能只导半份。

## 决定

我选了方案 C。

A 淘汰掉是因为官方建议保留，照着砍 80% 会删掉 Anthropic 明文让人留的内容。这点我是查过才确认的，先翻 `prompting-claude-opus-5` 确定 Response style 得留，再看 Fable 5 迁移指南，发现 Code style 剩下的两条（不为不可能的情况写错误处理、不为一次性操作做抽象）几乎一字不差对应官方推荐提示词，就一并留下了。

最后 CLAUDE.md 只删了 4 项，每项在 harness 里都找得到对应内容：

| 删除内容 | 已有覆盖 |
|---|---|
| 昨天新加的 6 行 When to delegate 段 | harness 里有三处同义指令：Agent 工具说明、会话级指令、Workflow 工具文档 |
| `Don't add comments... to code I didn't change` | harness 内置 `Write code that reads like the surrounding code: match its comment density, naming, and idiom`，正是博客的「after」示例 |
| `Don't add features beyond what was asked` | harness 整段 `# Delivering work` |
| DevLog 段的写作约定（emoji / 时间线 / Glossary） | `/devlog` 第 25、28 和 38-41 行，逐字对应 |

另外有一项我改写了，没有删。原来写的是「never add double-check instructions」，我改成了「strip verification scaffolding when you find it」，因为 Opus 5 指南的原话是 `**Delete** verification instructions`，让人删掉已有的脚手架，要是写成一条新禁令，方向就反了。

## 模块划分

`AGENTS.md` 拆成两份，各管一头：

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

- `AGENTS.md`（31 行）留住完整的跨工具入口职责，Index 段收成一句话指到 `Agents/INDEX.md`。
- `Agents/INDEX.md`（47 行）只放 8 条经验索引，跟经验文件同目录，链接改成同级相对路径，Obsidian 照样解析。
- `~/.claude/CLAUDE.md` 的导入从 `AGENTS.md` 切到 `Agents/INDEX.md`。
- `/devlog` 补第 7 步，接手旧 `AGENTS.md` 里的 Agents/ 工作流。

常驻行数从 183 行降到 150 行。

## 数据流

最有意思的是差点漏掉的那一环。我原计划直接把 `AGENTS.md` 移出全局导入，动手前扫了眼 `/devlog`，发现第 1 到第 7 步根本没提 `Agents/`，「写完案例再提炼英文经验」这套工作流只写在 `AGENTS.md:22-26` 里。

照原计划改不会报任何错，只是 `Agents/` 从此不再长新文件，可能几周都没人发现。

所以我把顺序调换了，先把工作流搬进 `/devlog` 第 7 步，再改导入。挪过去也更顺理成章，因为它管的是 `/devlog` 跑完后的事，本来就不该占常驻上下文。记忆文档正好有这么一条：

> If an entry is a **multi-step procedure** or only matters for one part of the codebase, move it to a **skill** or a path-scoped rule instead.

改完跑了完整性检查，8/8 个链接都可达，没有孤立的经验笔记：

```bash
for f in Agents/*.md; do b=$(basename "$f"); [ "$b" = "INDEX.md" ] && continue
  grep -q "($b)" Agents/INDEX.md || echo "  ORPHAN $b"; done
```

## 未做事项（YAGNI）

经验摘要我没压。每条 3 到 5 行看着长，可摘要本身就是用来预防的触发器，读到它就已经拿到教训了，不用点开文件。要是压成光秃秃的标题（「grep anchor vs ls trailing slash」），读者根本想不到该点开看，触发效果就没了。47 行自己踩出来的坑值得占上下文，27 行「这个 vault 是什么」不值。

`DevLog/CLAUDE.md` 我也没建。官方的做法是文件里只放一行 `@AGENTS.md`，在 vault 里自动加载，但绝大多数 `/devlog` 是在别的项目会话里调的，根本加载不到它，建了也是摆设。

带 `paths` frontmatter 的 `~/.claude/rules/` 同样没用上。8 条经验里只有 5 条能按路径划（chezmoi / hooks / shell / React / CSS），另外 3 条（`git add` pathspec、grep 锚点、MCP 配置位置）是按话题触发的，套不上路径范围。为省几百 token 引入一套符号链接加 frontmatter 的机制，不划算。

## 经验

动结构之前我会先 grep 一下，确认要搬的内容有没有第二份，因为只有一处的东西挪错了会悄无声息地消失。这次删的 4 项里有 3 项是先在 harness 或 skill 里找到逐字副本才动手的，Agents/ 工作流是孤本，靠多做一次 `Read` 才没丢。详见 [[zh/Agents/trimming-config-files-needs-a-sole-copy-check|trimming-config-files-needs-a-sole-copy-check]]。

官方给的数字量的到底是什么，得先看清楚。「删 80%」说的是 Claude Code 系统提示词，「低于 200 行」说的是用户的 CLAUDE.md，搞混了就会删错，所以读文档要把发布日期和指标对象一起看。

去重的好处不只是省 token，因为官方说重复或冲突的指令会拉低遵从度，「don't dispatch subagents carelessly」换着法说 3 遍，模型不会更听话，只会稀释信号。

## 相关

- [[zh/Cases/Debug/2026-07-25-subagents-disabled-by-stale-subscription-cache|2026-07-25-subagents-disabled-by-stale-subscription-cache]]
- [[zh/Agents/trimming-config-files-needs-a-sole-copy-check|trimming-config-files-needs-a-sole-copy-check]]
- [[zh/Cases/Design/2026-07-07-unifying-dual-account-claude-config|2026-07-07-unifying-dual-account-claude-config]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]]
