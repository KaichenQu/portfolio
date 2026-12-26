---
type: case-design
date: 2026-07-10
tags: [design, frontend, react, css, multi-agent]
aliases: [多 agent 并行改版, 按文件给 agent 分工, 交易台换皮, 深色模式图表不变色, CSS class 串台]
status: solved
---
# PriceAction-AB 的 Quiet Desk 改版：4 个并行 agent 与实际踩坑

我要给交易工作台 PriceAction-AB 重做全站视觉，它是个 [[zh/Glossary/SPA|SPA]]，也就是单页应用，用 React 配原生 CSS 自定义属性写的，不用 Tailwind，每个面板各有一份 CSS，token 全从 `tokens.css` 来。做法是协调者（主会话）先把基础层冻结住，再派 4 个 subagent 按文件归属把面板分开，并行改。

按文件分工也出了事，热力图的模式切换器样式全丢了。原因是有个 agent 把自己文件里的共享 class 当死代码删了，却没搜过全仓库，别人名下的组件还在用。最后协调者把这些基础规则搬进了各面板共用的 `base.css`。

## 背景与约束

硬约束是不用 Tailwind 和 CSS-in-JS，原来那套每个面板一份 CSS、`tokens.css` 管全部 token 的结构照旧，因为要做的是高密度的交易台，不是营销页。我要的是用 Quiet Desk 这套设计语言把视觉统一起来，第二轮再做几处功能改动，有 NY 时区坐标轴、持仓看板、watchlist v2 和 BYO-LLM。

协调者先重写了 `web/src/styles/tokens.css`（两套主题）、`web/src/styles/base.css` 和 `web/index.html` 的字体加载，把这些冻结为基础层，然后写 `docs/design/quiet-desk-brief.md`，让所有 agent 读同一份规格，最后才派 subagent。这个先后顺序是有意定的，因为基础层不先冻住，4 个 agent 会各用各的 token 写法，视觉就合不到一起了。

## 候选方案

### 方案 A：单个 agent 依次改面板

这个办法是让同一个会话挨个把面板改完，好处是 agent 之间不会打架，也不用划文件归属。可是面板多（shell/login、live workstation、screener/heatmap/shot、chat/modals），串行改太费时间，协调者还会退化成什么都包办的大 agent，并行就白设了。

### 方案 B：4 个 agent 并行，各自负责互不重叠的文件（采用）

分法是 shell/login 给 sonnet，live workstation 的图表逻辑最重，给 opus，screener + heatmap + shot 给 sonnet，chat + modals 界面最轻，给 haiku。四组文件互不重叠。这样有 4 倍并行度，每组只管一件事，审起来也方便。代价是文件归属只能管「谁写哪个文件」，管不了「谁用了谁的 class」，分段控件这类共享 CSS class 一跨归属边界就没人把关了。后来真的因为这个出了 bug，见下文 Bug 4。

## 决定

我选了方案 B，另外配两条措施，把拆分的代价压下去。

1. 每个 agent 要自己验。改完名下的文件后，用 Playwright 在浅色和深色主题下各截 1600x950（桌面）和 390x844（手机）的图，跑一遍 `npx tsc --noEmit`，自己看过了才能报完工。
2. 协调者集中审图，有问题直接打回。截图齐了就并排比对，发现毛病就恢复原来那个 agent，让它带着自己的上下文返工，不另起新会话。前后返工了 2 轮。

## Quiet Desk 设计语言

规格写在 `docs/design/quiet-desk-brief.md` 里，4 个 agent 都照着它做。

- 底色用中性色（`--bg`），上面放白色卡片（`--panel` / `--border`），12px 圆角（`--radius`），带柔和的墨色阴影，面板之间留出空隙，不用生硬的 1px 边框把满幅面板焊在一起。
- 主操作用炭灰胶囊按钮（`--primary`），靛蓝（`--accent`）只留给链接、焦点态、选中态和 20-EMA 线。紫色（`--mentor`）专给 AI mentor，也就是它的聊天气泡和分析流强调色，别的地方一律不借用。
- UI 正文用 Inter，数字、价格、时间戳和 ticker 一律用 IBM Plex Mono。Instrument Serif 要省着用，只给登录大标题和每个面板最多一行的空状态文案，面板标题和按钮不许用。
- 磨砂玻璃效果只给浮层，写法是 `backdrop-filter: blur(16px) saturate(1.4)`，每处都带 `@supports not (backdrop-filter: blur(1px))` 回退（`web/src/styles/chat.css:82-88`、`web/src/styles/live.css:141-146`、`web/src/styles/modals.css:90-94`）。

## 文件归属

```mermaid
flowchart TB
  F["协调者<br/>tokens.css + base.css + brief"]
  A1["外壳与登录<br/>sonnet"]
  A2["实时工作台<br/>opus"]
  A3["筛选器 + 热力图 + shot<br/>sonnet"]
  A4["聊天和模态框<br/>haiku"]
  V["各自用 Playwright 截图<br/>2 套主题 × 2 种视口 + tsc"]
  R["协调者审图<br/>2 轮返工（恢复原 agent）"]
  F --> A1 & A2 & A3 & A4
  A1 --> V
  A2 --> V
  A3 --> V
  A4 --> V
  V --> R
  classDef fix fill:#fdd
  class R fix
```

支持平移缩放、浅色深色切换和 PNG/SVG 导出的独立版本：[2026-07-10-quiet-desk-redesign-four-parallel-agents.html](../../../Cases/Design/2026-07-10-quiet-desk-redesign-four-parallel-agents.html)

## 第二轮功能改动

- NY 时区轴这条，`lightweight-charts` 内部按 UTC 画刻度，所以原始数据不做时区转换，只在展示层用 `Intl.DateTimeFormat({ timeZone: 'America/New_York' })` 格式化。`localization.timeFormatter` 和 `timeScale.tickMarkFormatter` 都接受自定义 formatter，定义在 `web/src/components/Chart.tsx:79`，接在 `:136` 和 `:138`。
- 热力图面板改成了持仓看板。新增的 `GET /api/spark`（`server/routes/public.js:69`）代理 Yahoo 日收盘价，内存缓存 `SPARK_TTL_MS = 10 * 60_000`（`server/routes/public.js:18`），一次最多查 40 个 symbol（`:70` 的 `.slice(0, 40)`），客户端再根据 `entry_record` 算等权 P&L% 曲线。
- Watchlist v2 的 ticker 图标从 `raw.githubusercontent.com/nvstly/icons` 拉，拉不到就退回首字母图标。新增 symbol 要过 quotes 端点校验，`/api/picks` 里 AI 推荐的标的也能一键加进来。
- DS-flash/DS-pro 分段控件去掉了，现在只剩 pro 档位，没什么可切的。
- BYO-LLM（自带 LLM provider）这一项，`SettingsModal` 写 `localStorage['ab-llm-custom']`，`/api/chat` 接一个 `llm` 覆盖字段，由 `server/llm.js:40` 的 `sanitizeLlmOverride` 校验清理，`server/routes/chat.js:165-166` 还加了 `POST /api/llm-test` 探针端点。测试时故意填错 key 再 grep 服务端日志，确认 key 没打进日志。

## Bug 与诊断

### Bug 1：图表 canvas 没跟着切深色

切到深色主题后，页面别的部分都暗下来了，图表的 K 线、网格和水印却还是浅色配色。原因是 `ThemeContext` 在自己的 `useEffect` 里改 `document.documentElement` 的 `data-theme`，而 React 先跑子组件的 effect，所以 `Chart.tsx` 的 effect 读到的还是切换前的旧值。

改法在 `web/src/components/Chart.tsx:41`，让 `readPalette()` 先自己幂等地调一次 `setAttribute('data-theme', theme)`，再调 `getComputedStyle`，这样就不用指望 `ThemeContext` 的 effect 顺序了。

### Bug 2：热力图色块撑满整行

某个板块只有 1 只股票时，它的色块会横着拉满整行，乍看像渲染坏了。原因是 `.heat-tile { flex: 1 1 120px }` 没设 `max-width`，一行里色块少的时候，flex-grow 就把多出来的空间全分给了它。

修法是加上 `max-width`，再按涨跌幅比例分 flex-grow。后来第二轮换成固定高度、账簿式布局的持仓看板，这个修法就整个不用了，见 `web/src/styles/heatmap.css`。

### Bug 3：图表空状态卡片内残留细线

图表没数据的时候，空状态卡片里还能看到几条不该有的细线。原因是 `lightweight-charts` 自己维护着几层独立堆叠的 canvas，轴刻度和水印画在 DOM 里更靠后的位置，就压过了后加的、没设 `z-index` 的空状态浮层。给 `.chart-empty` 加上 `z-index: 2` 和背景色就好了，见 `web/src/styles/live.css:101`。

### Bug 4：跨文件归属边界误删共享 CSS（值得记住的教训）

热力图面板的模式切换器变成了挤在一起、没有样式的方块。查下来是 live workstation 的 agent 在移掉模型切换控件时，把它自己负责的 `live.css` 里的 `.seg-ctrl` / `.seg-btn` 当死代码删了，可另一个 agent 负责的 `SectorHeatmap.tsx` 还在用这两个 class。`heatmap.css` 里只有覆写（`.heat-toolbar .seg-ctrl`、`.heat-toolbar .seg-btn`），基础规则一删，覆写没了落脚点，切换器的样式就全丢了。

问题出在判「死代码」的时候只 grep 了自己名下的文件，没搜全仓库。文件归属管得了谁写哪个文件，管不了谁用哪个 class，共享的 UI 样式一跨归属边界就没有现成的把关人。最后协调者把分段控件的基础规则搬进各面板共用的 `base.css`（`web/src/styles/base.css:43-51`），`heatmap.css` 只在 `:62-63` 留覆写。

### Bug 5：一键加 watchlist 时前缀重复

从 `/api/picks` 一键添加 symbol，watchlist 的 key 变成了 `NASDAQ:NASDAQ:AAPL`。原因是 `/api/picks` 返回的 symbol 有时已经是 `EXCHANGE:TICKER` 的格式，Watchlist 那边还是无条件往前拼 `NASDAQ:`。现在只在不含 `:` 时才补前缀，见 `web/src/components/Watchlist.tsx:211`（`` sym.includes(':') ? sym : `NASDAQ:${sym}` ``）。

### Bug 6：SessionRibbon 游标标签错位 1px

交易时段进度条上的当前时间标签，肉眼就能看出比所属阶段的色带高。用 `getBoundingClientRect()` 一量，标签在 `y=63`，色带在 `y=64`，差 1px。原因是 `.ribbon-cursor-label` 写了 `top: -1px`，比色带提前 2px 起画，修法是改成 `top: 1px`，见 `web/src/styles/ribbon.css:115`。

## 未做事项（YAGNI）

我没上 Percy、Chromatic 这类自动视觉回归工具，验收靠协调者手工对比 Playwright 截图。4 个 agent、2 轮返工这点体量，人工比对够便宜了，引入工具不划算。

跨 agent 的共享 class 清单我也没建，lint 规则没写。踩坑之后定下来的只是个约定（「共用样式放共享文件」），暂时没有工具强制执行。

## 经验

这次出错是因为判死代码的时候只搜了自己名下的文件。下次多 agent 按文件归属拆活，删之前必须 grep 全仓库，分段控件这类跨面板复用的样式一开始就该放进共享层（`base.css`），留在某个 agent 的私有文件里很容易让人当成本地死代码删掉。这条我提炼到了 [[zh/Agents/multi-agent-dead-code-deletion-needs-repo-wide-grep|multi-agent-dead-code-deletion-needs-repo-wide-grep]]。

派 subagent 之前，协调者要先把基础层（token、基础样式、字体）冻住，写进大家都读的那份规格（`quiet-desk-brief.md`），不然并行改下来，细节自然会走岔。

subagent 自验得覆盖实际会变的维度。这次 2 套主题 × 2 种视口加类型检查都盖到了，漏掉的是跨文件的 class 依赖，Bug 4 正好掉在这个盲区里。

`lightweight-charts` 这类 canvas 渲染库不认 CSS 自定义属性，所以得在 JS 里用 `getComputedStyle` 读出 token 再手动传进去。它们还管着几层独立堆叠的 canvas，很容易碰上层级意外，Bug 1 和 Bug 3 都是这类。

## 验证

`npx tsc --noEmit` 零报错，`vite build` 通过，Playwright e2e 7/7 通过。其中两条断言重写过，因为它们测的功能（模型分段控件、旧的 watchlist 切换 class）是这次有意删掉的，算不上回归。一共 9 个符合 Conventional Commits 的提交：

```
7a5962b docs(design): add quiet desk redesign brief
0ac290d feat(web): quiet desk design tokens, fonts, and shared base styles
af0dec9 feat(llm): custom provider override with settings modal and /api/llm-test
cf9701e feat(web): redesign shell navigation and login brand moment
b75ee42 feat(api): add /api/spark yahoo daily-close proxy for portfolio curve
b9a2511 feat(web): portfolio dashboard with equity curve, redesign screener and shot panes
de44969 feat(web): redesign live workstation, NY time axis, watchlist v2 with icons and AI add
1f8f3dc feat(web): frosted chat widget and overlay modals redesign
1e4c390 test(e2e): cover settings modal and watchlist drawer, drop removed model toggle
```

## 相关

- [[zh/Agents/multi-agent-dead-code-deletion-needs-repo-wide-grep|multi-agent-dead-code-deletion-needs-repo-wide-grep]]
- [[zh/Glossary/SPA|SPA]]
- [[zh/Glossary/TTL|TTL]]
- [[zh/Glossary/e2e|e2e]]
- [[zh/Glossary/LLM|LLM]]
