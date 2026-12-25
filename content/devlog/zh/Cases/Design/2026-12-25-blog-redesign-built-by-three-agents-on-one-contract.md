---
type: case-design
date: 2026-12-25
tags: [design, frontend, react, nextjs, css, multi-agent]
status: solved
publish: true
---
# 三个并行代理按同一份契约重做博客前端

==结论：`https://kelsonqu.com/blog` 从左侧文件树改成了顶栏加卡片索引的编辑风格博客，单次 [[zh/Glossary/PR|PR]] 合入上线（`KaichenQu/portfolio#33`，96 个文件，`+4,722 -1,004`，`/blog` 首屏 JS 109 kB）。三个写者代理在同一个 [[zh/Glossary/worktree|worktree]] 里并行改代码、零冲突，靠的是派发前冻结的三点契约：`.blog-root` 作用域类、`blog-theme.css` 主题变量文件，以及 `PostArt` 与 `pickArt` 配图接口。==

方案来自 2026-12-25 真实浏览器实测的 9 家美国 AI 公司博客，以及三套可交互 HTML 样稿。合并前，独立 diff 审查抓出 5 处缺陷；拿最终 `npm test` 对照提前记录的红基线，没有跳过或放宽测试就证明了零回归。

![三个并行写者代理在同一个 worktree 里按一份共享契约（.blog-root 作用域、blog-theme.css 主题变量与 PostArt/pickArt 接口）各自负责互不重叠的文件，最终汇入统一构建、独立审查与 24 张线上截图验收。](../../Diagrams/2026-12-25-blog-redesign-built-by-three-agents-on-one-contract.contract-split.svg)

## 背景与约束

站点仓库 `KaichenQu/portfolio`（Next.js 15.5 app router、React 19、Tailwind 3.4、`lucide-react`、Vitest 4.1.5）发布着约 145 篇中英文 DevLog 笔记（`/blog` 与 `/blog/zh`）。改版前，博客页面沿用主页左侧栏，挂着常驻文件树、commit-graph 索引和 `public/blog/covers/` 下的卡通鸭子封面。

owner 要求参照美国 AI 公司博客重做前端（点名先看 Claude）：先调研、再重做、最后自动部署上线，文字、图标和配图一起做。四条硬约束框住了范围：

- 首页 `/` 和项目页不能变动。
- 不加新的运行时依赖，只用现有包（`lucide-react`、`next/font/google`、Tailwind 3.4）和静态 SVG。Python 生成脚本只在本地出图时跑，`next build` 不依赖 Python。
- 现有功能全保留：每篇笔记都能从索引到达，标题与标签搜索、`?topic=` URL 参数、`/`/`j`/`k` 快捷键、标签页和中英文切换都要正常。
- 未改动的 `main` 本来就有 5 条失败测试（269 条通过）：`scripts/publish-devlog.test.mjs` 里 3 条被本地 `commit-msg` hook 拦在临时仓库提交上，`src/lib/devlog.locale.test.ts:45` 和 `src/lib/devlog.test.ts:130` 在高负载下各超时 1 次（5,000 ms）。

## 调研发现

2026-12-25，中档调研代理（Sonnet）在真实浏览器里按 1440 px 和 390 px 实测了 9 个站点：`claude.com/blog`（跳转 `/resources/articles`）、`claude.dev/blog/`、`anthropic.com`（news、engineering、research）、`openai.com/news/`、`cursor.com/blog`、`deepmind.google/blog/`、`vercel.com/blog`、`cognition.com/blog`。

直接决定版面的几组实测值：

- 除 Cognition 保留左侧导航外，其余站点全用顶栏。
- 首页大多把主推位（Claude、Cursor、DeepMind）和三列卡片（OpenAI、Vercel）结合起来，390 px 手机宽度下全收成单列，无横向溢出。
- 文章页单栏正文宽度落在 605 到 677 px 之间（Claude 633 px、claude.dev 660 px、Anthropic 625 px、OpenAI 669 px、Cursor 645 px、DeepMind 617 px、Vercel 677 px、Cognition 605 px），正文字号 15 到 18 px、行高 1.5 到 1.7，图表可撑宽到 769 到 966 px。
- `anthropic.com` 和 `claude.com` 用 20×20 单线图标标内容类型和元数据；`claude.com` 每篇配一张方形手绘线稿加单色块。

## 候选方案

动站点代码前，三个并行代理各做出一整套首页加文章页 HTML 样稿（均验过 390、673、884、1440 px），拼成 327 KB 的对比页 `variants.html`，通过 `orca artifacts share` 发给 owner 选定。

| 维度 | A：Claude Resources（选定） | B：claude.dev | C：OpenAI News |
| --- | --- | --- | --- |
| 观感 | 暖纸编辑风、手绘封面 | 高密度终端笔记本 | 白底、无衬线、文章标题居中 |
| 字体 | Source Serif 4 标题、Instrument Sans 正文与 UI、JetBrains Mono | IBM Plex Mono UI、Instrument Sans 正文 | 全站 Inter、JetBrains Mono |
| 配色（浅 / 深） | `#faf9f5` / `#141413`，近黑文字，细边框 | 同中性色，`#c15f3c` 强调色 | 白底，颜色全在渐变封面上 |
| 正文栏宽 | 640 px | 660 px | 669 px |
| 索引结构 | 主推卡 + 3 列转 1 列卡片 + 紧凑列表行 | `图标 · 日期 · 标题 · 时长` 紧凑行 | 1:1 封面卡片网格 |
| 配图成本 | 每篇一图，由生成器一次性摊平 | 每类 16×16 像素图标（最低） | 每篇一张 1:1 渐变立体风封面 |

## 决定

**选定方案 A。** 长篇排查与设计案例配暖色纸面和衬线标题比等宽终端列表（方案 B）好读，而方案 A 每篇一张封面的成本由 Python 生成器一次性付清，不用逐篇手画。较早案例以及技巧、教训、速查表、术语表借用方案 B 的紧凑行，145 篇笔记全都能扫一遍，不用堆 145 张大卡片。

owner 看完对比页确认选 A，同时改了配图方向：

> Claude风格可以 图可以做类似的 不然太像了

第一版手绘线加色块太贴近 `claude.com` 原样。`build-art` 整套重画了 47 张封面，换成站点自己的画风：墨蓝钢笔线配排线阴影，蓝、青、红、叶绿四色错位套印色块，每张图里都藏着一只芥末黄橡皮鸭。`build-shell` 和 `build-article` 随后把 Notebook 磁贴和文章头图底色切到新画板，删掉残留的 `--blog-lavender` 和 `--blog-peach` 变量。

## 代码化配图

47 张 SVG 放在 `src/components/blog/art/`，由仓库里的 Python 生成器 `scripts/blog-art/`（`set.py`、`pen.py`）产出：

```sh
uv run --no-project --python 3.14 --with numpy==2.5.5 --with shapely==2.2.0 scripts/blog-art/set.py
```

干净副本重跑一次，47 张 SVG 逐字节一致；以后改画风只需改脚本看 diff。47 张单行 SVG 合计 138 KB，服务端直接内联渲染，构建期不依赖 Python，浏览器也不下发整张配图映射表。`src/lib/blog-art.ts` 的 `pickArt(note)` 给最近 9 篇案例指定主题图，其余笔记按 slug、类型和标签确定性分配 `{ name, hue }`，让索引里相邻文章尽量不撞图，并配有单元测试。

## 模块拆分与共享契约

三个写者代理（`build-shell`、`build-article`、`build-art`）同时编辑 `/Users/kelsonqu/orca/workspaces/portfolio/blog-frontend-redesign`，全按派发前冻结的 `build/BRIEF.md` 分工，没有任何两方改同一文件：

1. 所有博客路由包在 `.blog-root` 内，浅深色变量集中在 `src/components/blog/blog-theme.css`。`build-shell` 最先写出该文件，让另外两路马上用上真实变量名。
2. `build-art` 第一步先建好可导入的 `src/components/blog/post-art.tsx` 占位实现（`PostArt({ note, size, className })` 与 `Drawing({ name, hue, size })`），其余两路不等 47 张图画完就能联调。
3. 文件归属互不重叠：
   - 模块 1（`build-shell`）：`blog-theme.css`、`blog-layout.tsx`、`blog-index.tsx`、`blog-index-interactions.tsx`、`blog-index.css`、`note-list.tsx`、`tag-page.tsx`、`explorer.tsx`、`language-link.tsx`、`topic-filter.ts`、`sidebar-nav.tsx`，以及博客布局、索引和标签页 `page.tsx` 与对应测试。
   - 模块 2（`build-article`）：`note-page.tsx`、`note-body.css`、`src/app/globals.css`（独占编辑权，把 `#note-body` 迁出）、`mermaid.tsx`、`src/lib/devlog.ts`、`src/lib/note-icons.ts`、文章 `page.tsx`、`src/app/blog/[slug]/opengraph-image.tsx` 与对应测试。
   - 模块 3（`build-art`）：`post-art.tsx`、`src/lib/blog-art.ts`、`src/components/blog/art/`、`scripts/blog-art/`。

三路共用 `http://localhost:3111` 开发服务器，各自用 [[zh/Glossary/Playwright|Playwright]] 截图脚本 `shoot.mjs` 跑 390、673、884、1440 px 浅深色检查，再跑各自目录的 `vitest` 和 `npx tsc --noEmit`；整包 `npm run build` 和全量 `npm test` 留给主控统一跑。

## 独立审查与红基线验证

三路合拢后先跑通生产构建（`next start` 起在 3112 端口，24/24 张截图全过），再由新上下文审查代理读未提交 diff，不看建造者的推理过程。它没报阻塞项，查出 5 处实打实的缺陷，在一轮返工里全修完：

1. 顶栏「浏览笔记」面板在键盘焦点移出 `<nav>` 后不会关闭，补了焦点失焦逻辑和对应测试。
2. 按 Escape 后 `/`、`j`、`k` 快捷键全部失灵，因为按键守卫只要看到焦点在任意 `<button>` 上就提前返回，修复后补了 4 条按键测试。
3. `src/components/blog/mermaid.tsx` 里的 `readableClasses` 正则只改每行第一个 `:::root`，漏掉同行的 `A:::root --> B:::root`，改成全局匹配并补了单测。
4. `src/app/globals.css` 里的 `.scrollbar-hide` 和空 `@layer utilities` 全仓已无引用，一并删掉。
5. 只剩 `src/app/page.tsx` 还在用 `SidebarNav`，去掉只给旧博客用的非首页分支和旧测试；`@tailwindcss/typography` 也随最后一个使用者从 `package.json` 移除。

[[zh/Glossary/regression|回归]]测试拿最终结果跟 `main` 基线逐项对照（[[zh/Techniques/baseline-diff-verification-on-a-red-baseline|基线比对验证]]）：

| 运行 | 结果 | 明细 |
| --- | --- | --- |
| `main` 基线 | 5 失败，269 通过 | `scripts/publish-devlog.test.mjs` 3 条（本地 `commit-msg` hook）+ `src/lib/devlog*.test.ts` 2 条超时 |
| 最终 `npm test` | 4 失败，360 通过（共 364） | 同样的 3 条 `publish-devlog.test.mjs` + 1 条 `src/lib/devlog.locale.test.ts` 负载超时 |
| 单独重跑 | 39 通过，0 失败 | `npx vitest run src/lib/devlog.locale.test.ts src/lib/devlog.test.ts` |

## 提交流程碰到的关卡

提交和开 PR 时触发了三道本地守卫：

- `commit_guard.py` 拒绝 `git add -A`，要求按路径名暂存（`git add package.json package-lock.json tailwind.config.ts src scripts/blog-art`）。
- 本地 `commit-msg` hook 拒绝 commit message 里的 `Closes #32`，关闭 issue 的关键字只能写在 PR 正文里。
- `pr.md` 第 3 行贴上前后对比截图链接 `https://share.orca.dev/a/33exINteyn_X` 后，`commit_guard.py` 仍挡下 `gh pr create`。查 `~/.claude/scripts/commit_guard.py:38` 发现正则写死了旧域名 `https://share\.onorca\.dev/`，而新版 `orca artifacts share` 返回 `share.orca.dev`。用 `curl` 实测两个域名对同一 ID 都返回 `200 text/html; charset=utf-8`，于是 PR 正文改填 `share.onorca.dev`，把过期的正则报给 owner，不在站点任务里顺手改 dotfiles。

## 验证与结果

提交 `8215fe5`（`feat(blog): redesign the blog with a top bar, card index and drawn covers`）开了 `KaichenQu/portfolio#33`（关闭 `#32`），squash-merge 为 `714a14142e306aea4a7f37b1a6a643ac630d2c51`。

- 改动量：96 个文件，`+4,722 -1,004`（测试 `+703 -162`，配图生成器 `+837`，47 张 SVG 138 KB，两份分享卡子集字体 89 KB，业务代码约 `+3,100 -840`）。
- 构建检查：`npm run lint` 退出 0，`npx tsc --noEmit` 退出 0，`npm run build` 退出 0（`/blog` 路由 JS 2.31 kB，首屏 JS 109 kB）。
- 线上验收（`https://kelsonqu.com`）：8 次轮询后上线；6 条路径（`/blog`、`/blog/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync`、`/blog/zh`、`/blog/zh/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci`、`/blog/tags/git`、`/`）在 390、673、884、1440 px 下的 24 张截图全部 `scrollWidth == clientWidth`（`ok`）。所有页面返回 HTTP 200，Open Graph 分享图返回 `200 image/png`，`/sitemap.xml` 返回 200。

## 未做项

- 保留 `public/blog/covers/` 下的旧卡通封面和 `cover-art.tsx`，需要切回旧封面时成本低。
- 笔记正文里原本就有 3 个指向独立 `.html` 的链接，站点从未提供过这些文件（改版前后都 404），本次不动。
- `~/.claude/scripts/commit_guard.py` 里的旧域名正则归 dotfiles 管，不混在站点 PR 里改。

## 经验

- ==参考外部站点做样稿时，第一版就要用自己的配图画风。== 第一版样稿照搬参考站的线稿加色块，owner 虽然认可版面，但打回了配图，多花了一整轮 47 张 SVG 重画和三路色板清理。
- 动手前先测一遍 `main` 基线。提前记下 `npm test` 原有的 5 条失败，才能在最终跑出 4 条失败时直接证明零回归，不用跳过或放宽任何断言（[[zh/Techniques/baseline-diff-verification-on-a-red-baseline|基线比对验证]]、[[zh/Techniques/vitest-flakes-under-cpu-load|Vitest 在 CPU 负载下的闪失]]）。
- 并行编辑前先把接缝冻住。先把 `.blog-root`、`blog-theme.css` 和 `PostArt` 占位接口落盘，再放三路同时改，避免了 [[zh/Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents|Quiet Desk 四代理改版]] 里出现过的跨边界样式漂移；而新上下文 diff 审查仍抓出了各路单测漏掉的快捷键和正则 bug。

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
