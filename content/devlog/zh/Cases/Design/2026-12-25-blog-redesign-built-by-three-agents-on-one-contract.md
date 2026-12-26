---
type: case-design
date: 2026-12-25
tags: [design, frontend, react, nextjs, css, multi-agent]
aliases: [博客改版, 多代理写前端, 封面图代码生成, 仿官方博客风格, 配图被打回重画]
status: solved
publish: true
---
# 三个并行代理按同一份契约重做博客前端

我的个人技术博客上午刚从左侧文件树改成顶栏的编辑风格，当天下午我就把第一版配图打回了，于是封面和正文排版又重做了一遍。配图在选样稿时就嫌太像 `claude.com`，重画过一套，上线后看了还是不满意，最后换成了代码写的扁平色块封面。两轮改动都是让几个写者代理在同一个工作树里按事先冻结的文件归属契约并行写代码，最后再由独立的 diff 审查和视觉审查收口。

第一轮（`KaichenQu/portfolio#33`，96 个文件，`+4,722 -1,004`，`/blog` 首屏 JS 109 kB）是从 9 家美国 AI 公司的博客和三套可交互的 HTML 样稿起步的，那 9 家都是 2026-12-25 在真实浏览器里实测的。动手前先冻结了三点契约（`.blog-root`、`blog-theme.css`、`PostArt`/`pickArt`），三个写者代理在同一个 [[zh/Glossary/worktree|worktree]] 里做完，零冲突。合并前独立 diff 审查抓出 5 处缺陷，最终的 `npm test` 跟动手前记下的、`main` 上本来就失败的那几条一对，没跳过也没放宽任何测试就证明了零回归。

![三个并行写者代理在同一个 worktree 里按一份共享契约（.blog-root 作用域、blog-theme.css 主题变量与 PostArt/pickArt 接口）各自负责互不重叠的文件，最终汇入统一构建、独立审查与 24 张线上截图验收。](../../Diagrams/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.contract-split.svg)

## 背景与约束

站点仓库 `KaichenQu/portfolio`（Next.js 15.5 app router、React 19、Tailwind 3.4、`lucide-react`、Vitest 4.1.5）上发布着约 145 篇中英文 DevLog 笔记（`/blog` 与 `/blog/zh`）。改版之前，博客页面沿用主页的左侧栏，挂着常驻的文件树、commit-graph 索引，还有 `public/blog/covers/` 下面的卡通鸭子封面。

我要求参照美国 AI 公司的博客把前端重做一遍（点名让先看 Claude），先调研，再重做，最后自动部署上线，文字、图标和配图一起做。范围由四条硬约束框住：

- 首页 `/` 和项目页不能变动。
- 不加新的运行时依赖，只用现有的包（`lucide-react`、`next/font/google`、Tailwind 3.4）和静态 SVG。Python 生成脚本只在本地出图时跑，`next build` 不依赖 Python。
- 现有功能全保留：每篇笔记都能从索引点到，标题与标签搜索、`?topic=` URL 参数、`/`/`j`/`k` 快捷键、标签页和中英文切换都要正常。
- 没改过的 `main` 本来就有 5 条失败测试（269 条通过）：`scripts/publish-devlog.test.mjs` 里 3 条在临时仓库提交时被本地 `commit-msg` hook 拦住，`src/lib/devlog.locale.test.ts:45` 和 `src/lib/devlog.test.ts:130` 在高负载下各超时 1 次（5,000 ms）。

## 调研发现

2026-12-25，一个中档调研代理（Sonnet）在真实浏览器里按 1440 px 和 390 px 实测了 9 个站点：`claude.com/blog`（跳转 `/resources/articles`）、`claude.dev/blog/`、`anthropic.com`（news、engineering、research）、`openai.com/news/`、`cursor.com/blog`、`deepmind.google/blog/`、`vercel.com/blog`、`cognition.com/blog`。

直接决定版面的是这几组实测值：

- 除了 Cognition 还留着左侧导航，其余站点全用顶栏。
- 首页大多是主推位（Claude、Cursor、DeepMind）加三列卡片（OpenAI、Vercel），到 390 px 手机宽度全收成单列，没有横向溢出。
- 文章页单栏正文宽度落在 605 到 677 px 之间（Claude 633 px、claude.dev 660 px、Anthropic 625 px、OpenAI 669 px、Cursor 645 px、DeepMind 617 px、Vercel 677 px、Cognition 605 px），正文字号 15 到 18 px，行高 1.5 到 1.7，图表可以撑宽到 769 到 966 px。
- `anthropic.com` 和 `claude.com` 用 20×20 的单线图标标内容类型和元数据；`claude.com` 每篇配一张方形手绘线稿加单色块。

## 候选方案

动站点代码之前，三个并行代理各做了一整套首页加文章页的 HTML 样稿（390、673、884、1440 px 都验过），拼成一个 327 KB 的对比页 `variants.html`，用 `orca artifacts share` 发给我选。

| 维度 | A：Claude Resources（选定） | B：claude.dev | C：OpenAI News |
| --- | --- | --- | --- |
| 观感 | 暖纸编辑风、手绘封面 | 高密度终端笔记本 | 白底、无衬线、文章标题居中 |
| 字体 | Source Serif 4 标题、Instrument Sans 正文与 UI、JetBrains Mono | IBM Plex Mono UI、Instrument Sans 正文 | 全站 Inter、JetBrains Mono |
| 配色（浅 / 深） | `#faf9f5` / `#141413`，近黑文字，细边框 | 同中性色，`#c15f3c` 强调色 | 白底，颜色全在渐变封面上 |
| 正文栏宽 | 640 px | 660 px | 669 px |
| 索引结构 | 主推卡 + 3 列转 1 列卡片 + 紧凑列表行 | `图标 · 日期 · 标题 · 时长` 紧凑行 | 1:1 封面卡片网格 |
| 配图成本 | 每篇一图，由生成器一次性摊平 | 每类 16×16 像素图标（最低） | 每篇一张 1:1 渐变立体风封面 |

## 决定

最后定的是方案 A。长篇的排查和设计案例，配暖色纸面和衬线标题比等宽的终端列表（方案 B）好读，方案 A 每篇一张封面的成本又可以靠 Python 生成器一次付清，不用逐篇手画。较早的案例，还有技巧、教训、速查表、术语表这些栏目，借用方案 B 的紧凑行，这样 145 篇笔记都能一眼扫过去，不用堆 145 张大卡片。

我看完对比页确认选 A，同时改了配图方向：

> Claude风格可以 图可以做类似的 不然太像了

第一版手绘线加色块跟 `claude.com` 原样贴得太近。`build-art` 把 47 张封面整套重画，换成站点自己的画风，用墨蓝钢笔线配排线阴影，蓝、青、红、叶绿四色错位套印色块，每张图里还藏着一只芥末黄的橡皮鸭。`build-shell` 和 `build-article` 接着把 Notebook 磁贴和文章头图的底色切到新画板，删掉残留的 `--blog-lavender` 和 `--blog-peach` 变量。这套图上午随 `KaichenQu/portfolio#33` 上了线，当天下午就换掉了（见下面「第二轮：封面与正文排版」）。

## 代码化配图

第一轮的 47 张 SVG 当时放在 `src/components/blog/art/`，由仓库里的 Python 生成器 `scripts/blog-art/`（`set.py`、`pen.py`）产出。它们上午上线，当天就被新封面替掉了（见下面「第二轮：封面与正文排版」）。

```sh
uv run --no-project --python 3.14 --with numpy==2.5.5 --with shapely==2.2.0 scripts/blog-art/set.py
```

拿干净副本重跑一次，47 张 SVG 逐字节一致，所以改画风只要改脚本、看 diff 就行。47 张单行 SVG 合计 138 KB，由服务端直接内联渲染，构建期不依赖 Python，浏览器也不用下载整张配图映射表。`src/lib/blog-art.ts` 里的 `pickArt(note)` 给最近 9 篇案例指定主题图，其余笔记按 slug、类型和标签确定性地分配 `{ name, hue }`，让索引里相邻的文章尽量不撞图，并配了单元测试。

## 模块拆分与共享契约

三个写者代理（`build-shell`、`build-article`、`build-art`）同时在改 `/Users/kelsonqu/orca/workspaces/portfolio/blog-frontend-redesign`，全按派发前冻结的 `build/BRIEF.md` 分工，没有任何两方改同一个文件。

1. 所有博客路由都包在 `.blog-root` 里，浅深色变量集中在 `src/components/blog/blog-theme.css`。`build-shell` 最先写出这个文件，另外两路马上就能用真实的变量名。
2. `build-art` 第一步先建好能导入的 `src/components/blog/post-art.tsx` 占位实现（`PostArt({ note, size, className })` 与 `Drawing({ name, hue, size })`），另外两路不用等 47 张图画完就能联调。
3. 文件归属互不重叠：
   - 模块 1（`build-shell`）：`blog-theme.css`、`blog-layout.tsx`、`blog-index.tsx`、`blog-index-interactions.tsx`、`blog-index.css`、`note-list.tsx`、`tag-page.tsx`、`explorer.tsx`、`language-link.tsx`、`topic-filter.ts`、`sidebar-nav.tsx`，以及博客布局、索引和标签页 `page.tsx` 与对应测试。
   - 模块 2（`build-article`）：`note-page.tsx`、`note-body.css`、`src/app/globals.css`（独占编辑权，把 `#note-body` 迁出）、`mermaid.tsx`、`src/lib/devlog.ts`、`src/lib/note-icons.ts`、文章 `page.tsx`、`src/app/blog/[slug]/opengraph-image.tsx` 与对应测试。
   - 模块 3（`build-art`）：`post-art.tsx`、`src/lib/blog-art.ts`、`src/components/blog/art/`、`scripts/blog-art/`。

三路共用 `http://localhost:3111` 开发服务器，各自用 [[zh/Glossary/Playwright|Playwright]] 截图脚本 `shoot.mjs` 跑 390、673、884、1440 px 的浅深色检查，再跑自己目录的 `vitest` 和 `npx tsc --noEmit`。整包 `npm run build` 和全量 `npm test` 留给主控统一跑。

## 独立审查与红基线验证

三路合拢以后先跑通生产构建（`next start` 起在 3112 端口，24/24 张截图全过），然后让一个新上下文的审查代理读未提交的 diff，它看不到建造者的推理过程。它没报阻塞项，查出了 5 处实打实的缺陷，一轮返工全修完了。

1. 顶栏「浏览笔记」面板在键盘焦点移出 `<nav>` 以后不会关，补了焦点失焦逻辑和对应测试。
2. 按过 Escape 之后 `/`、`j`、`k` 快捷键全部失灵，因为按键守卫只要看到焦点在任意 `<button>` 上就提前返回，修好后补了 4 条按键测试。
3. `src/components/blog/mermaid.tsx` 里的 `readableClasses` 正则只改每行第一个 `:::root`，同一行的 `A:::root --> B:::root` 就漏了，改成全局匹配并补了单测。
4. `src/app/globals.css` 里的 `.scrollbar-hide` 和空的 `@layer utilities` 全仓已经没有引用，一起删了。
5. 只剩 `src/app/page.tsx` 还在用 `SidebarNav`，于是去掉只给旧博客用的非首页分支和旧测试，`@tailwindcss/typography` 也跟着最后一个使用者从 `package.json` 移除了。

[[zh/Glossary/regression|回归]]测试是拿最终结果跟 `main` 基线逐项对照的（[[zh/Techniques/baseline-diff-verification-on-a-red-baseline|基线比对验证]]）：

| 运行 | 结果 | 明细 |
| --- | --- | --- |
| `main` 基线 | 5 失败，269 通过 | `scripts/publish-devlog.test.mjs` 3 条（本地 `commit-msg` hook）+ `src/lib/devlog*.test.ts` 2 条超时 |
| 最终 `npm test` | 4 失败，360 通过（共 364） | 同样的 3 条 `publish-devlog.test.mjs` + 1 条 `src/lib/devlog.locale.test.ts` 负载超时 |
| 单独重跑 | 39 通过，0 失败 | `npx vitest run src/lib/devlog.locale.test.ts src/lib/devlog.test.ts` |

## 提交流程碰到的关卡

提交和开 PR 的时候碰上了三道本地守卫。先是 `commit_guard.py` 不让 `git add -A`，要求按路径名暂存（`git add package.json package-lock.json tailwind.config.ts src scripts/blog-art`）。然后本地 `commit-msg` hook 拒掉了 commit message 里的 `Closes #32`，因为关闭 issue 的关键字只能写在 PR 正文里。

第三道是 `pr.md` 第 3 行已经贴了前后对比截图链接 `https://share.orca.dev/a/33exINteyn_X` 了，`commit_guard.py` 还是挡下了 `gh pr create`。查 `~/.claude/scripts/commit_guard.py:38` 发现正则写死了旧域名 `https://share\.onorca\.dev/`，而新版 `orca artifacts share` 返回的是 `share.orca.dev`。用 `curl` 实测两个域名对同一个 ID 都返回 `200 text/html; charset=utf-8`，所以 PR 正文改填 `share.onorca.dev`，过期的正则只报给了我，没有在站点任务里顺手改 dotfiles。

## 验证与结果

提交 `8215fe5`（`feat(blog): redesign the blog with a top bar, card index and drawn covers`）开了 `KaichenQu/portfolio#33`（关闭 `#32`），squash-merge 为 `714a14142e306aea4a7f37b1a6a643ac630d2c51`。

- 改动量：96 个文件，`+4,722 -1,004`（测试 `+703 -162`，配图生成器 `+837`，47 张 SVG 138 KB，两份分享卡子集字体 89 KB，业务代码约 `+3,100 -840`）。
- 构建检查：`npm run lint` 退出 0，`npx tsc --noEmit` 退出 0，`npm run build` 退出 0（`/blog` 路由 JS 2.31 kB，首屏 JS 109 kB）。
- 线上验收（`https://kelsonqu.com`）：8 次轮询后上线；6 条路径（`/blog`、`/blog/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync`、`/blog/zh`、`/blog/zh/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci`、`/blog/tags/git`、`/`）在 390、673、884、1440 px 下的 24 张截图全部 `scrollWidth == clientWidth`（`ok`）。所有页面返回 HTTP 200，Open Graph 分享图返回 `200 image/png`，`/sitemap.xml` 返回 200。

## 第二轮：封面与正文排版

2026-12-25，`KaichenQu/portfolio#33` 上线几小时后，我打开 `https://kelsonqu.com/blog` 就把配图打回了，让正文也一起重看：

> 内容也看看 图重做 做的好看点 多用icon 或者生成图

之前的底线没变（「Claude风格可以 图可以做类似的 不然太像了」）。动手前先派了两个从没看过页面的代理，在 390 px 和 1440 px 下各自把 47 张线稿和正文页面审了一遍。

配图路线比了三个方案：

| 方案 | 覆盖范围 | 结论 |
| --- | --- | --- |
| A：代码编写的扁平色块 SVG 封面 | 32 篇案例与 5 张主题地图 | 选定 |
| B：已安装的 `lucide-react` 图标 | 其余笔记、归档与标签行、`h2` 标题 | 选定 |
| C：生成的位图封面 | 独立封面插槽 | 暂缓（当前席位无生图工具，有工具的席位配额受限） |

位图插槽（`note.cover`）留着当兜底，有代码封面就先显示代码封面，没有才显示位图，以后随时能把生成图放进去。这条规则来自一次纠错，美术评审里写的是「没有笔记用位图封面字段」，写插槽的代理扫了目录，发现 32 篇案例里有 25 篇在用，原计划的删除就改成了兜底逻辑。

美术评审自己画的样张看着像柱状图，所以主控先手画了三张参考封面，照着它们冻住了 `briefs/contract.md`。每张封面单独放在 `src/components/blog/covers/<slug>.svg`，根节点严格是 `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" id="cover">`，通过 `<use href="file.svg#cover">` 引用。颜色全走 5 个继承来的 CSS 变量（`--cv-g`、`--cv-m`、`--cv-k`、`--cv-d`、`--cv-o`），按类型（debug、design、map）和深浅主题赋值。画面是 3 到 9 块扁平色块，其中恰好一块陶土色（`--cv-o`）标出故障点、决策点或者枢纽。五个代理在同一个 worktree 里按互不重叠的文件归属并行干活，三路画封面（12、12、13 张），一路做插槽和图标，一路改正文渲染器。

正文的改动全在渲染期做，笔记的 Markdown 原文一个字没动。教训类笔记拆出带规则面板的小节，代码块标上 Output / Command / SQL / Text 并加复制按钮，图片尺寸从 SVG 里读（120 篇笔记里的 130 张图），表格和图框改成有名字、能聚焦的区域，架构图在浅色下融进纸面、深色下反色。

审查一共走了四轮。第一轮是独立 diff 审查，零阻塞项，修了 6 处问题（剪贴板写入失败没捕获、表格和图框的 tab 焦点没名称、Mermaid 缺 `tabindex`、两处代码块标签不准、两篇教训小节首字母小写、分享卡颜色解析缺单测）。

接着是对着运行中页面的第一轮视觉审查。5:2 的文章横幅在 8 篇里裁掉了 40% 的高度，有 3 张封面容易看错（像人体、像快餐招牌、像核辐射标志），归档行和标签行去掉旧图后空荡荡的，中文标题在词中间折行，主题筛选只筛案例，还有 4 个图标表意不对。修法是横幅改成 2:1 并给每张封面配纵向焦点，重画 9 张封面，每行加一个 40 px 按类型着色的图标块，`note-title.tsx` 用 `Intl.Segmenter("zh-Hans", { granularity: "word" })` 加 `<wbr>` 按词组断行（Chromium 里 CSS `word-break: auto-phrase` 对中文不起作用），主题筛选覆盖所有分区，每个 `h2` 配图标。

第二轮视觉审查里 6 项过了 4 项，2 项部分通过。最新那篇的封面在 451 × 453 px 的近方形主推位里把页框裁掉了，看起来像横杠上顶着个球；另外有 1 张像韭菜，1 张像 Wi-Fi 图标，还有 3 条中文标题折行别扭（`每 30/s`、`加载失/败`、`悄/悄`），相邻两张卡片几乎撞图。

第三轮收口时加了一条规则重画 5 张封面，要求主体和陶土色块落在中央方形 x 200 到 1000 内，并且落在高 600 单位的带状区里，带状区中心就是横幅焦点。`phrases()` 改成把数字和单位、连续的单字绑在一起（95 条中文标题里改了 10 条，不再把词劈开），37 张封面全部拼到一张 2:1 总览图里统一复核。两轮视觉返工一共重画了 12 张不同的封面。途中还抓出拼版脚本的 bug，它取了最先匹配到的 `--cv-*` 规则，正好是 `.dark`，结果「浅色」拼版出成了深色，打开图片才发现。

最后合进单个 [[zh/Glossary/PR|PR]]（`KaichenQu/portfolio#35`，关闭 `#34`，squash-merge 为 `591d4cc`），前后对比见 `https://share.orca.dev/a/CavjawRzkMf8` ：

- 改动量：118 个文件，`+2,480 -1,651`（28 个源码与测试文件 `+2,030 -650`，38 个封面文件 `+450`，删除 52 个旧线稿与生成器文件 `-1,001`）。
- 构建与测试：`npm run lint`、`npx tsc --noEmit`、`npm run build` 都退出 0（665 个静态页，`/blog` 路由 JS 2.91 kB，首屏 JS 115 kB）；`npm test` 398 通过、3 失败，3 条全在 `scripts/publish-devlog.test.mjs`，跟 `main` 原有的失败一致（本地 `commit-msg` hook 拦了夹具的提交信息）。
- 生产构建版面实测：8 个页面在 390、673、884、1440 px 下的 32 组页面与宽度组合全部 `scrollWidth == clientWidth`；1440 px 下点目录跳到标题时，标题停在距顶 31.6 px。

## 未做项

`public/blog/covers/` 下的旧卡通封面和 `cover-art.tsx` 没删，想切回旧封面成本很低，位图兜底插槽用的也是它们。

手机屏的宽架构图没有重画，390 px 下比屏幕宽的图现在还是在图框里横向滚动。

笔记正文里原本就有 3 个链接指向单独的 `.html`，站点从来没提供过这些文件（改版前后都 404），这次没动。

`~/.claude/scripts/commit_guard.py` 里的旧域名正则归 dotfiles 管，没混进站点 PR 里改。

## 经验

第一版样稿照搬了参考站的线稿加色块，我认可了版面，却把配图打回了，结果多花了一整轮 47 张 SVG 重画和三路色板清理。下次参考外部站点做样稿，第一版就要用自己的配图画风。

美术评审说没有笔记用位图封面字段，实际 32 篇案例里有 25 篇在用，查了目录树才把原计划的删除改成兜底规则。所以评审里「没有谁在用」这类否定前提，进方案前要先核对目录。

封面按 3:2 拼版验收，漏掉了 2:1 横幅和 451 × 453 px 主推位的裁切，多花了两轮重画，拼版脚本先抽到 `.dark` 变量这件事，也是打开图才发现的。下次验收封面要看真实插槽里的裁剪效果，生成的拼版图也要打开确认主题变量（[[zh/Agents/review-delegated-visual-work-by-opening-the-screenshots|review-delegated-visual-work-by-opening-the-screenshots]]）。

这次因为动手前先测了 `main` 基线，提前记下了 `npm test` 原有的 5 条失败，最后跑出 4 条失败时可以直接证明零回归，不用跳过或者放宽任何断言，下次动手前我还会先测一遍（[[zh/Techniques/baseline-diff-verification-on-a-red-baseline|基线比对验证]]、[[zh/Techniques/vitest-flakes-under-cpu-load|Vitest 在 CPU 负载下的闪失]]）。

这次先把 `.blog-root`、`blog-theme.css` 和 `PostArt` 占位接口落盘，再放三路同时改，就没出现 [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|Quiet Desk 四代理改版]]里那种跨边界的样式漂移；不过各路单测漏掉的快捷键和正则 bug，还是靠新上下文的 diff 审查才抓出来。下次并行编辑前我也会先把共用的接口定下来。

## 相关

- [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|PriceAction-AB 的 Quiet Desk 改版：4 个并行 agent 与实际踩坑]]
- [[zh/Cases/Design/2026-11-21-acceptance-gates-for-a-delegated-ui-redesign|委托另一组 agent 改版界面的验收关卡]]
- [[zh/Cases/Design/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync|私有笔记库的同步脱敏与发布]]
- [[zh/Techniques/drawing-module-boundaries|模块边界]]
- [[zh/Techniques/baseline-diff-verification-on-a-red-baseline|基线比对验证]]
- [[zh/Techniques/vitest-flakes-under-cpu-load|Vitest 在 CPU 负载下的闪失]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|YAGNI 与当前需求]]
- [[zh/Agents/multi-agent-dead-code-deletion-needs-repo-wide-grep|multi-agent-dead-code-deletion-needs-repo-wide-grep]]
- [[zh/Agents/review-delegated-visual-work-by-opening-the-screenshots|review-delegated-visual-work-by-opening-the-screenshots]]
- [[zh/Agents/site-url-constant-is-not-proof-the-host-resolves|site-url-constant-is-not-proof-the-host-resolves]]
- [[zh/Glossary/PR|PR]] · [[zh/Glossary/worktree|worktree]] · [[zh/Glossary/Playwright|Playwright]] · [[zh/Glossary/DOM|DOM]] · [[zh/Glossary/SEO|SEO]] · [[zh/Glossary/regression|回归（regression）]]
