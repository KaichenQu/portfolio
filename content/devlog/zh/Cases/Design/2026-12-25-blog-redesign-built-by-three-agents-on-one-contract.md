---
type: case-design
date: 2026-12-25
tags: [design, frontend, react, nextjs, css, multi-agent]
aliases: [博客改版, 多代理写前端, 封面图代码生成, 仿官方博客风格, 配图被打回重画]
status: solved
publish: true
---
# 三个并行代理按同一份契约重做博客前端

我的博客一天里重做了两轮。上午把左侧文件树换成了顶栏加卡片的编辑风格，下午我看了线上的配图还是不满意，封面和正文排版又重做了一遍。两轮的做法一样，先冻结一份文件归属契约，让几个代理在同一个 [[zh/Glossary/worktree|worktree]] 里并行写，最后交给没看过实现过程的代理审 diff、审页面。

第一轮三路并行，零冲突，独立审查抓出 5 处缺陷。动手前我先记下了 `main` 上本来就失败的测试，所以最后没跳过也没放宽任何一条，就证明了零回归。第二轮的时间主要花在配图上，封面前后重画了 12 张。

![三个并行写者代理在同一个 worktree 里按一份共享契约（.blog-root 作用域、blog-theme.css 主题变量与 PostArt/pickArt 接口）各自负责互不重叠的文件，最终汇入统一构建、独立审查与 24 张线上截图验收。](../../Diagrams/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.contract-split.svg)

## 约束

- 首页和项目页不能变动。
- 不加新的运行时依赖，只用现有的包和静态 SVG。
- 现有功能全保留：每篇笔记都能从索引点到，搜索、`?topic=`、快捷键、标签页和中英文切换都要正常。
- 没改过的 `main` 本来就有 5 条失败测试，3 条被本地 `commit-msg` hook 拦住，2 条在高负载下超时。

## 方案

动手前，一个调研代理在真实浏览器里实测了 9 家美国 AI 公司的博客。除了一家还留着左侧导航，其余全用顶栏；首页大多是主推位加三列卡片，到手机宽度收成单列；文章正文栏宽落在 605 到 677 px 之间。

然后三个代理各做了一整套首页加文章页的 HTML 样稿，拼成一页发给我选。

| 维度 | A：Claude Resources（选定） | B：claude.dev | C：OpenAI News |
| --- | --- | --- | --- |
| 观感 | 暖纸编辑风、手绘封面 | 高密度终端笔记本 | 白底、无衬线、文章标题居中 |
| 索引结构 | 主推卡 + 3 列转 1 列卡片 + 紧凑列表行 | `图标 · 日期 · 标题 · 时长` 紧凑行 | 1:1 封面卡片网格 |
| 配图成本 | 每篇一图，由生成器一次性摊平 | 每类 16×16 像素图标（最低） | 每篇一张 1:1 渐变立体风封面 |

我选了 A。长篇的排查和设计案例配暖色纸面和衬线标题，比等宽的终端列表好读；较早的案例和技巧、教训这些栏目借用 B 的紧凑行，145 篇笔记不用堆 145 张大卡片。同时我改了配图方向：

> Claude风格可以 图可以做类似的 不然太像了

第一版手绘线加色块跟 `claude.com` 贴得太近，于是 47 张封面整套换成站点自己的画风重画了一遍。

## 契约与并行

三个写者代理同时改同一个 worktree，没有任何两方改同一个文件，靠的是派发前冻结的三点。

1. 所有博客路由都包在 `.blog-root` 里，浅深色变量集中在 `blog-theme.css`。负责外壳的那一路最先写出这个文件，另外两路马上就能用真实的变量名。
2. 负责配图的那一路第一步先建好能导入的 `PostArt` 占位实现，另外两路不用等 47 张图画完就能联调。
3. 文件归属互不重叠，外壳和索引、文章页、配图各归一路。

各路只跑自己目录的测试和截图检查，整包构建和全量测试留给主控统一跑。

## 审查与验证

三路合拢以后，一个新上下文的审查代理读未提交的 diff，它看不到建造者的推理过程。它没报阻塞项，查出了 5 处实打实的缺陷，一轮返工全修完了。其中两处各路自己的单测都没碰到：按过 Escape 之后 `/`、`j`、`k` 快捷键全部失灵，还有一个正则只改每行第一处匹配，同一行有两处就漏了。

[[zh/Glossary/regression|回归]]是拿最终结果跟 `main` 基线逐项对照的（[[zh/Techniques/baseline-diff-verification-on-a-red-baseline|基线比对验证]]）：

| 运行 | 结果 | 明细 |
| --- | --- | --- |
| `main` 基线 | 5 失败，269 通过 | 3 条本地 `commit-msg` hook + 2 条超时 |
| 最终 `npm test` | 4 失败，360 通过（共 364） | 同样的 3 条 + 1 条负载超时 |
| 单独重跑超时的两个文件 | 39 通过，0 失败 | |

第一轮合进 `KaichenQu/portfolio#33`，96 个文件，`+4,722 -1,004`，`/blog` 首屏 JS 109 kB。上线后 6 条路径在 390、673、884、1440 px 下的 24 张截图全部没有横向溢出。

## 第二轮

上线几小时后，我打开线上博客就把配图打回了，让正文也一起重看：

> 内容也看看 图重做 做的好看点 多用icon 或者生成图

配图最后两条路一起用：32 篇案例和 5 张主题地图用代码写的扁平色块 SVG 封面，其余笔记用已安装的 `lucide-react` 图标。生成位图暂缓，因为当前席位没有生图工具。每张封面是 3 到 9 块扁平色块，颜色全走 5 个 CSS 变量，其中恰好一块陶土色标出故障点、决策点或者枢纽。五个代理还是按互不重叠的文件归属并行，三路画封面，一路做插槽和图标，一路改正文渲染器。正文的改动全在渲染期做，笔记的 Markdown 原文一个字没动。

审查一共走了四轮。先是独立 diff 审查，零阻塞项，修了 6 处问题；然后是对着运行中页面的视觉审查，两轮返工一共重画了 12 张封面。问题主要是三类：横幅和近方形的主推位把封面裁坏了，有几张容易看错（像人体、像快餐招牌、像核辐射标志），中文标题在词中间折行。折行最后是用 `Intl.Segmenter` 按词组加 `<wbr>` 解决的，因为 Chromium 里 CSS `word-break: auto-phrase` 对中文不起作用。

第二轮合进 `KaichenQu/portfolio#35`，118 个文件，`+2,480 -1,651`。`npm test` 398 通过、3 失败，3 条跟 `main` 原有的失败一致。旧的卡通封面没删，留着当位图兜底；390 px 下比屏幕宽的架构图没有重画，还是在图框里横向滚动。

## 经验

第一版样稿照搬了参考站的线稿加色块，我认可了版面，却把配图打回了，结果多花了一整轮 47 张 SVG 的重画。下次参考外部站点做样稿，第一版就要用自己的配图画风。

美术评审说没有笔记用位图封面字段，实际 32 篇案例里有 25 篇在用，查了目录树才把原计划的删除改成兜底规则。所以评审里「没有谁在用」这类否定前提，进方案前要先核对目录。

封面按 3:2 拼版验收，漏掉了 2:1 横幅和主推位的裁切，多花了两轮重画。下次验收封面要看真实插槽里的裁剪效果（[[zh/Agents/review-delegated-visual-work-by-opening-the-screenshots|review-delegated-visual-work-by-opening-the-screenshots]]）。

这次因为动手前先测了 `main` 基线，记下了原有的 5 条失败，最后跑出 4 条失败时可以直接证明零回归，不用跳过或者放宽任何断言，下次动手前我还会先测一遍。

这次先把 `.blog-root`、`blog-theme.css` 和 `PostArt` 占位接口落盘，再放三路同时改，就没出现 [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|Quiet Desk 四代理改版]]里那种跨边界的样式漂移；不过各路单测漏掉的快捷键和正则 bug，还是靠新上下文的 diff 审查才抓出来。

## 相关

- [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|PriceAction-AB 的 Quiet Desk 改版：4 个并行 agent 与实际踩坑]]
- [[zh/Cases/Design/2026-11-21-acceptance-gates-for-a-delegated-ui-redesign|委托另一组 agent 改版界面的验收关卡]]
- [[zh/Techniques/drawing-module-boundaries|模块边界]]
- [[zh/Techniques/baseline-diff-verification-on-a-red-baseline|基线比对验证]]
- [[zh/Techniques/vitest-flakes-under-cpu-load|Vitest 在 CPU 负载下的闪失]]
- [[zh/Agents/review-delegated-visual-work-by-opening-the-screenshots|review-delegated-visual-work-by-opening-the-screenshots]]
