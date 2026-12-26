---
type: case-design
date: 2026-11-09
tags: [design, frontend, nextjs, seo, privacy, redaction, git, vercel]
aliases: [脱敏发布, 笔记发到博客, 敏感词打码, 笔记自动上博客, www 域名解析不到]
status: solved
---
# 私有笔记库的同步脱敏与发布

我想给个人主页（Next.js 15、公开的 GitHub 仓库、Vercel 从 `main` 部署）加个 `/blog`，把这个笔记库发出去。麻烦在于库本身是私有的，不少笔记写着公司里的系统。所以我让脱敏只在一个地方跑，就是把笔记拷进公开仓库的那个同步脚本，脚本里所有检查都在第一次写文件之前跑完，任何一项不过就直接中止，所以浏览器拿到的只会是打过码的文本。

首次公开同步发了 113 篇笔记、18 张图，另外扣下 10 篇，因为这些笔记敏感的是故事本身。结果上线核对时还是抓出了 bug，三个 PR、两轮 review、185 个测试全漏过去了。`SITE_URL` 指向 `www.kelsonqu.com`，可这个主机名根本没有 [[zh/Glossary/DNS|DNS]] 记录，后来改成指向主域就好了。

![同步时先在内存中给笔记脱敏，通过十种文本视图检查后才写入镜像并发布。](../../Diagrams/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync.pipeline.svg)

## 背景与约束

- 仓库是公开的，提交进去的东西就算以后删了，历史里也一直在。
- 开工时一共 123 篇笔记，其中 14 篇带着工作系统的 `project:` 标记，正文里有环境名、环境变量和内部 PR 号。
- 我先后定了下面四条。
  1. 自动部署。
  2. 发布时脱敏，打码的地方画成马赛克。
  3. 以后的笔记一条命令就能发。
  4. 敏感在故事本身的先扣下。
- 站点跑在 Tailwind 3 上，任务说明里定了不升 Tailwind 4，也不引 Quartz、Fumadocs 或 Contentlayer 依赖。

## 候选方案

### 博客版式

| 候选 | 2026-11-09 的 star 数 | 结果 |
| --- | --- | --- |
| Quartz 4（`jackyzha0/quartz`，MIT） | 13,558 | 参考版式，站内原生实现 |
| fumadocs | 13,581 | 要 Tailwind 4，本站是 Tailwind 3 |
| timlrx `tailwind-nextjs-starter-blog` | 10,555 | 看过，没选 |
| astro-paper | 5,197 | 基于 Astro，不是 Next.js |

Quartz 是专门给 Obsidian 内容做的，双链、`==高亮==`、Mermaid、按目录组织都支持。可它是独立的静态站生成器，嵌不进 Next.js 应用，所以我只照着它的布局写，左边目录树，中间正文，右边大纲和反向链接，再加上标签页。

### 脱敏放在哪一步

脱敏可以放在浏览器里做，用 CSS 模糊把原文遮住，但原文照样留在公开仓库和构建出的 HTML 里，所以我没用。我选的是同步时在拷贝脚本里做，这样仓库和构建产物里从头到尾只有打完码的文本。

### 规则放在哪里

规则清单本身就是敏感词表，不能放进公开仓库。我把它放在私有笔记库的 `_meta/redactions.txt`，也可以用 `DEVLOG_REDACTIONS` 指到别处，文件缺了或者是空的，同步就中止。

## 决定

私有文本要进公开仓库，只能走 `scripts/sync-devlog.mjs` 这一个入口。它把所有笔记和图读进内存里脱敏，再对输出跑一遍兜底检查，有一项不过就一个文件都不写。镜像要进 git 暂存区也只有一条路，就是 `npm run devlog:publish`。

命中的文本会换成一串 U+2592（中等灰度方块），串的长度是命中词长向上取整到 4 的倍数、最多 24，从码的长度看不出原词到底多长（`scripts/sync-devlog.mjs:104-106`）。页面再把每一串包成 `span.redacted`，画成马赛克（`src/components/blog/mosaic.tsx:7-18`）。

## 文本的第二份拷贝

除了正文，同样的文字在 frontmatter 和 SVG 这些地方还有拷贝，每一处都得单独处理。

| 拷贝 | 处理 | 位置 |
| --- | --- | --- |
| frontmatter 里的 `project`、`links`、`source`、`triggers` | 镜像里直接剔除 | `scripts/sync-devlog.mjs:35` |
| 根元素 `content` 属性里的 draw.io 可编辑源码 | 剥掉 | `scripts/sync-devlog.mjs:318-331` |
| 每个 `<switch>` 里的 PNG 标签备份 | 剥掉；文本替换碰不到位图 | `scripts/sync-devlog.mjs:324-330` |
| SVG 残留的任何 `data:` 内容 | 同步中止 | `scripts/sync-devlog.mjs:434-437` |
| 输出里出现扣住笔记的文件名 | 同步中止 | `scripts/sync-devlog.mjs:287-291` |

## 两种敏感

有些笔记里不能公开的只是名字、主机名、标识符这类词，靠规则就能遮住，这是词级敏感。

另一些笔记不能公开的是讲的那件事，比如客户是谁、基础设施怎么搭的，这是叙事敏感。就算把名词全遮掉，读的人还是看得出发生了什么，规则解决不了，所以我直接给它们标 `publish: false`。

最后一共扣下 10 篇。先前发给我的消息说是 9 篇，漏数了一篇技巧笔记，后面的消息里更正了。扣掉它们之后要打的码也少了一大截，首次全量同步在 18 篇笔记和 8 张图里打了 397 处，扣完之后只剩 9 篇笔记和 3 张图里的 101 处。

## 指向扣住笔记的链接

公开的笔记里还有链接指着扣下的那些，16 篇里一共 26 个双链。解析不到的双链会把目标文件名直接显示出来，专题页在每个链接旁边还配着一行摘要，所以光看链接就可能知道扣下的笔记写了什么。同步脚本在套规则之前先处理这些链接（`scripts/sync-devlog.mjs:187-232`）。

1. 如果列表里某一行的链接全指向扣下的笔记，整行删掉。
2. 其余指向扣下笔记的链接，换成固定 8 个字符的码。
3. 如果某一节原本有列表项，第 1 步之后全删光了，就连标题带引言一起删掉。原本就没有列表项的节保留。
4. 输出里任何地方要是还残留着扣下笔记的文件名或 slug，兜底检查直接中止。

第 3 步是看镜像的时候补的，因为跑完第 1 步，专题页里冒出来 5 节只剩光秃秃的标题。

## 独立隐私审查

脱敏那个 PR 做过独立审查，拿真实笔记库没查出泄露，不过找出几个出了错还照样放行的口子。

| 问题 | 修法 | 测试 |
| --- | --- | --- |
| 规则逐条串行跑在上一条的输出上，前一条打码可能毁掉后一条 lookbehind 或重叠字面量的上下文；兜底检查又在打完码的文本上重跑同一批规则，抓不出漏网。 | 在原文上收齐所有规则命中区间，合并重叠区间后一次性打码（`scripts/sync-devlog.mjs:146-176`）。 | `scripts/sync-devlog.test.mjs:188`、`:198` |
| 兜底检查只看原始输出。 | 每条规则对着每个输出文件的多种视图复查一遍，命中即中止（`scripts/sync-devlog.mjs:244-293`）。 | `scripts/sync-devlog.test.mjs:499` |
| 规则解析放过了格式错的行。 | `/` 开头的行必须严格符合 `/body/flags`；行尾空白报错；报错只报行号（`scripts/sync-devlog.mjs:65-102`）。 | `scripts/sync-devlog.test.mjs:233` |
| `publish:` 什么值都收。 | 只认 `true` 或 `false`，不区分大小写，可加引号（`scripts/sync-devlog.mjs:48-58`）。 | `scripts/sync-devlog.test.mjs:277`、`:289` |
| 解析不了的 frontmatter 当成了正文，`publish: false` 随之失效。 | 直接报错（`scripts/sync-devlog.mjs:38-46`）。 | `scripts/sync-devlog.test.mjs:108` |

兜底检查不只看原始输出，还会先把拆开或编码过的词还原成几种视图再查。

| 视图 | 还原什么 |
| --- | --- |
| raw | 原样不动 |
| tags joined、tags spaced | `<span>` 或 `<br/>` 拆开的词 |
| entities | 词里的 `&#160;` 或数字实体 |
| unicode spaces | 不换行空格和其他 Unicode 空格 |
| whitespace collapsed | 软换行 |
| percent decoded | `%20` |
| emphasis removed | `**`、`_`、`~~`、`==` |
| all, tags joined / all, tags spaced | 上面几步串起来，对付两步拆分 |

这轮审查让脱敏 PR 的测试从 148 个涨到 181 个（同步测试 24 → 52，发布测试 4 → 9），后来修删空节的问题又加了 4 个，一共 185 个。

## 发布命令

两个镜像目录还是留在 gitignore 里（`.gitignore:44-46`），`npm run devlog:publish` 用 `git add -f -A -- <两个目录>` 强行加进去，这样在别处随手跑一下 `git add -A` 也不会把镜像暂存上。

| 守卫 | 位置 |
| --- | --- |
| 不在 `main` 上拒绝 | `scripts/publish-devlog.mjs:36-38` |
| 两目录外有暂存就拒绝，`git add` 前后各用 `--no-renames` 查一次 | `scripts/publish-devlog.mjs:26-34`、`:39`、`:52` |
| `origin/main..HEAD` 非空就拒绝，防本地旧提交搭车 | `scripts/publish-devlog.mjs:40-44` |
| 磁盘和暂存区都没的目录跳过，因空匹配 pathspec 会让 `git add` 失败 | `scripts/publish-devlog.mjs:47-51` |
| 提交后确认跟 `origin/main` 的 diff 全落在两目录里，否则撤回提交 | `scripts/publish-devlog.mjs:57-68` |
| push 遭拒就撤回提交，下次从干净状态重跑 | `scripts/publish-devlog.mjs:69-76` |

## 无人值守发布

当天我又要求把发布里的手工步骤去掉。现在笔记库的 `main` 每次有新推送，GitHub Actions 就会跑 `npm run devlog:publish`，它把笔记库和站点两个仓库都检出来，让 `DEVLOG_DIR` 指向笔记库的检出目录，再用 deploy key（只对单个仓库有效的 SSH 密钥，这里只能写站点仓库）把镜像推上去。

这样一来，新笔记公开之前就没人看一眼了，所以案例单独设了关口。`Cases/` 下面的笔记或者 `type: case-*` 的笔记，只有 frontmatter 里写了 `publish: true` 才会发，没写这一行的跟 `publish: false` 一样扣下，计进 `held for review` 那一行（`scripts/sync-devlog.mjs` 里的 `holdReason`）。关口同时看目录和类型，`type` 漏写或者拼错了也溜不过去。它不看 `project:`，因为有 18 篇案例压根没有这个字段。其他类型的笔记默认发布，除非写了 `publish: false`。

之前已经公开的 24 篇案例都补上了 `publish: true`，两个案例模板默认是 `publish: false`。CI 第一次跑打印的是 `held for review: 0` 和 `devlog: nothing changed, nothing committed`。

## 模块划分

| 单元 | 职责 |
| --- | --- |
| `loadPatterns` | 解析笔记库规则文件，有歧义就报错 |
| `hideUnpublished` | 删或打码指向扣住笔记的链接，清理删空的节 |
| `maskText` | 合并区间后打码；SVG 另查实体解码视图 |
| `stripSvg` | 剥注释、根元素 `content` 属性和 PNG 标签备份 |
| `assertClean` | 兜底检查：每条规则、每个扣住文件名在每种视图上复查 |
| `syncDevlog` | 先全量读入检查，再写并清理两目标目录，只打计数 |
| `publishDevlog` | 上述 git 守卫 |

## 数据流

1. 先读规则文件，缺失、为空或者格式不对就中止。
2. 读发布目录下的每篇笔记，标了 `publish: false` 的记为扣下，不拷贝。
3. 对每篇要发的笔记，如果有规则命中了文件名或 slug，或者源文件里本来就有 U+2592，就中止。没有的话去掉私有字段，藏掉指向扣下笔记的链接，打码，再跑兜底检查。
4. 已发笔记引用到的每张 SVG 都要剥离、打码、跑兜底检查，里面还有 `data:` URI 就中止。
5. 到这一步才写 `content/devlog/` 和 `public/blog/diagrams/`，顺手删掉不再发布的文件。
6. `devlog:publish` 提交这两个目录并推到 `main`，Vercel 接着部署。

## 结果

```
notes: 113 copied, 10 skipped, 0 removed; diagrams: 18 copied, 0 removed
redacted: 101 matches in 9 notes and 3 diagrams (0 entity-encoded in SVGs)
held-back links: 21 list lines dropped, 5 links masked, 5 sections removed
```

| 检查 | 结果 |
| --- | --- |
| 131 个镜像文件兜底视图 | 每种视图 0 命中 |
| `npm test` | 27 个文件，185 个测试 |
| 线上 `/sitemap.xml` | 201 个 URL，113 个笔记页 |
| 两篇扣住笔记 URL | 404 |
| `/blog` HTML 里扣住笔记文件名 | 0 |

## 上线核对时才发现的问题

`src/lib/seo.ts:3` 里的 `SITE_URL` 原来写的是 `https://www.kelsonqu.com`，2025 年就进了仓库，早于这次的改动。可 `www` 没有 DNS 记录，站点走的是主域。于是所有 canonical 链接、`og:url`、`og:image` 和 sitemap 条目指向的都是解析不了的主机，社交分享卡片自然加载不出图。

三个 PR、两轮 review、185 个测试全放过了它，因为没有哪一步真去解析过这个主机名，测试只是拿 URL 跟这个常量比。会话开头还没写代码时跑过一次 `dig`，在命令沙箱里超时了，之后再没重跑。

```
$ dig +short blog.kelsonqu.com www.kelsonqu.com kelsonqu.com
;; connection timed out; no servers could be reached
```

这个问题是部署完做核查的时候才发现的。

```
$ for h in kelsonqu.com www.kelsonqu.com; do printf '%s: ' "$h"; dig +short "$h" | tr '\n' ' '; echo; done
kelsonqu.com: 172.67.161.130 104.21.65.89
www.kelsonqu.com:
$ curl -sS -o /dev/null -w '%{http_code} %{remote_ip}\n' https://www.kelsonqu.com/blog
curl: (6) Could not resolve host: www.kelsonqu.com
000
```

修复是把 `SITE_URL`、`public/robots.txt`、README 里的链接和 `src/app/sitemap.test.ts` 全改成主域，部署之后又验了一遍。

```
<link rel="canonical" href="https://kelsonqu.com"/>
og:image fetch: 200 image/png 24878
sitemap www entries: 0
```

## 未决事项

- Shiki 的正则引擎（oniguruma wasm）在 jsdom 里跑不起来，这个还没解决，所以 `src/lib/devlog.test.ts` 固定用 node 环境（`src/lib/devlog.test.ts:1`），组件测试渲染不了笔记。修法是把 Shiki 换成它的 JavaScript 正则引擎，等真需要这种测试的时候再做。
- `www.kelsonqu.com` 到现在还没有 DNS 记录，手动敲这个地址什么都打不开，加一条指向主域的 CNAME 就能解决。

## 范围之外（YAGNI）

- 不引 Quartz、Fumadocs 或 Contentlayer 依赖，也不做 Tailwind 4 迁移。
- 不处理 `<switch>` 里的 `<text>` 备份，库里的图没有这种东西。
- 两个目标目录不处理符号链接。
- 扣下的笔记不会改写成能发的版本，想放出来就删掉它的 `publish: false`，再跑发布命令。

参见 [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]。

## 经验与小技巧

下次我还是会在拷贝文本的那一步脱敏，因为只在显示时遮住的话，仓库和 HTML 里还是原文。规则表我也会留在私有的源头那边，跟它要保护的代码分开，毕竟表里列的就是敏感词。

下次要说一个文件已经脱敏完了，我会先把同一段文字的其他拷贝列全，frontmatter、内嵌的编辑器源码、位图备份、链接目标都算。打码的时候所有规则都在原文上取区间，合并后一次打完，因为一条规则要是跑在另一条的输出上，它看到的就不是写它时针对的那段文字了。兜底检查如果只是在打完码的文本上把同一批规则重跑一遍，查不出任何新东西，得让它看输出的其他视图。

每篇笔记我会先分清敏感的是某个词还是整个故事，只有前一种靠脱敏能解决。

站点 URL 写成了常量，不代表这个主机名解析得了，见 [[zh/Agents/site-url-constant-is-not-proof-the-host-resolves|site-url-constant-is-not-proof-the-host-resolves]] 和 [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]。另外在命令沙箱里跑 `npm ci`，缓存要放到 `$TMPDIR` 下面，见 [[zh/Agents/npm-ci-eperm-inside-the-command-sandbox|npm-ci-eperm-inside-the-command-sandbox]]。

## 相关

- [[zh/Agents/site-url-constant-is-not-proof-the-host-resolves|site-url-constant-is-not-proof-the-host-resolves]]
- [[zh/Agents/npm-ci-eperm-inside-the-command-sandbox|npm-ci-eperm-inside-the-command-sandbox]]
- [[zh/Agents/git-add-multi-pathspec-fails-atomically|git-add-multi-pathspec-fails-atomically]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]
- [[zh/Glossary/DNS|DNS]] · [[zh/Glossary/SEO|SEO]] · [[zh/Glossary/PR|PR]]
