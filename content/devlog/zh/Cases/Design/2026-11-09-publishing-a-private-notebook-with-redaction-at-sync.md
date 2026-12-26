---
type: case-design
date: 2026-11-09
tags: [design, frontend, nextjs, seo, privacy, redaction, git, vercel]
aliases: [脱敏发布, 笔记发到博客, 敏感词打码, 笔记自动上博客, www 域名解析不到]
status: solved
---
# 私有笔记库的同步脱敏与发布

我想把这个笔记库发成博客，放在个人主页上。笔记库是私有的，不少笔记写的是公司里的系统，而网站的代码放在公开仓库里，提交进去的东西就算以后删了，历史里也一直看得到。所以敏感词必须在笔记进公开仓库之前就去掉。

这件事我全交给一个脚本做。它把笔记拷过去，拷的时候顺便给敏感词打码，任何一项检查不过就一个文件都不写。第一次同步发了 113 篇笔记和 18 张图，另外扣下 10 篇没发，因为这些笔记写的那件事本身就不能公开。打码没出问题，不过上线以后核对，查出了另一个毛病：所有 canonical 链接（告诉搜索引擎哪个是正式地址）指向的网址根本不存在，三个 PR、两轮评审、185 个测试都没发现。

![脚本先在内存里给笔记打码，再从十种视图检查一遍，全过了才写文件和发布。](../../Diagrams/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync.pipeline.svg)

## 做法

1. 读取、打码、检查全在内存里做完，所有检查都过了才开始写文件。
2. 敏感词换成一串灰色方块，页面上画成马赛克。方块的个数向上取整到 4 的倍数，最多 24 个，看不出原词到底多长。
3. 标了不公开的笔记不拷贝，指向它们的链接也要删掉或者打码。因为链接会显示目标笔记的名字，我的专题页在每个链接旁边还配了一行摘要。这样的链接在 16 篇笔记里有 26 个。
4. 最后再兜底查一遍，输出里只要还有敏感词，或者还有扣下的笔记名，同步就中止。

敏感的文字不光出现在正文里。笔记开头的私有字段直接去掉。图文件里还存着可以编辑的源码，图上的标签也另外存成了图片，这两样也都去掉，因为替换文字改不到图片里的内容。

发布是一条命令，只提交放拷贝文件的那两个目录。要是不在主分支上，或者还有别的改动暂存着、等着推送，它都不会执行。

当天我又要求把手工跑命令这一步也去掉，所以现在笔记库的主分支每次有推送，GitHub Actions 都会自动跑这条命令。可这样一来，新笔记公开之前就没人看了，所以记录具体某件事的那类笔记，也就是案例，要多过一道检查：笔记里写明可以发的才发，什么都没写的先扣下，等人看过再说。

## 两种敏感

有些笔记里不能公开的只有名字、主机名、标识符，靠规则就能遮住。另一些笔记是写的那件事本身就不能公开，比如客户是谁、基础设施怎么搭的。就算名词全遮掉，读的人还是看得懂发生了什么，所以这种笔记整篇扣下。

| | 扣下之前 | 扣下之后 |
| --- | --- | --- |
| 打码的地方 | 397 | 101 |
| 涉及的笔记 | 18 | 9 |
| 涉及的图 | 8 | 3 |

## 选型

| 问题 | 选定 | 没选 |
| --- | --- | --- |
| 在哪一步打码 | 拷贝脚本里，仓库和构建出的页面从头到尾只有打完码的文本 | 在浏览器里模糊掉，原文还留在仓库和 HTML 里 |
| 敏感词表放哪里 | 私有笔记库里，文件缺了或者是空的，同步就中止 | 公开仓库里，词表自己就写着敏感词 |
| 博客版式 | 照着 Quartz 的布局在站内自己写 | Quartz 本身是独立的建站工具，嵌不进 Next.js 应用；Fumadocs 要 Tailwind 4，本站是 Tailwind 3；Astro Paper 不是 Next.js 的 |

## 审查查出的漏洞

另外做了独立审查，拿真实的笔记库跑了一遍脚本，没查出泄露，不过找到几处漏洞，脚本在这些地方漏了东西也照样放行。其中两处出在打码和兜底检查上。

- 规则是一条接一条跑的，后一条处理的是前一条的输出。前一条打的码可能把后一条要看的上下文遮掉，后一条就会漏。兜底检查又是在打完码的文本上重跑同一批规则，所以漏了也看不出来。现在所有规则都直接在原文上匹配，重叠的地方先合并，最后一次打完码。
- 兜底检查只看原始输出，敏感词要是让标签或者换行拆开了，或者换成了编码写法，就可能混过去。现在每个文件要按十种形式各查一遍，一种是原样，其余九种先把这些写法还原了再查，有的只还原其中一种，有的几种一起还原。

## 失效的网址

网站自己的地址写成了常量，前面带着 `www`。这个常量 2025 年就在仓库里了，比这次的改动还早，可 `www` 没有 [[zh/Glossary/DNS|DNS]] 记录。于是所有 canonical 链接、分享预览图和 sitemap 条目，指向的都是解析不了的主机，分享到社交平台的卡片也就加载不出图。

一直没人发现，是因为没有哪一步真去解析过这个主机名，测试也只是拿网址跟这个常量比。写代码之前查过一次 DNS，在命令沙箱里超时了，后来没再重查。部署完核对的时候才看到：

```text
curl: (6) Could not resolve host: www.kelsonqu.com
```

修法是全部改成不带 `www` 的地址。再部署以后，预览图能加载了，sitemap 里也没有 `www` 了。`www` 到现在还没有 DNS 记录，手动敲这个地址什么都打不开。

## 经验

打码要在拷贝文本的那一步就做。要是等到显示的时候才遮，仓库和 HTML 里还是原文，所以下次我还会这么做。敏感词表我也会继续放在私有的笔记库里，不跟网站的代码放在一起。

想说某个文件已经干净了，先把同样的文字还会出现在哪些地方列全。这次除了正文，还有笔记开头的字段、图里嵌的源码、标签的图片和链接的目标。

兜底检查得查第一遍没查过的东西。在打完码的文本上重跑同一批规则，查不出新问题，所以这次打码要是漏了词，它也发现不了。

动手之前先分清，不能公开的是某几个词，还是整件事，因为打码只能解决前一种。

代码里把网址写成了常量，也不能说明这个主机真的存在。这次三个 PR、两轮评审、185 个测试都没发现，上线以后核对才查出来。

## 参考

- 这次的工作：issue #4，PR #5、#6、#7、#8
- 同步脚本：`scripts/sync-devlog.mjs`；敏感词表：`_meta/redactions.txt`
- 发布命令：`npm run devlog:publish`，在 `scripts/publish-devlog.mjs` 里
- 案例的关口：笔记开头的 `publish: true` 或 `publish: false`
- 写错的常量：`src/lib/seo.ts` 里的 `SITE_URL`
- 看过的版式：Quartz 4（`jackyzha0/quartz`）、fumadocs、timlrx `tailwind-nextjs-starter-blog`、astro-paper
- 还没解决：Shiki 的正则引擎在 jsdom 里跑不起来，组件测试渲染不了笔记，换成它的 JavaScript 正则引擎就能修

## 相关

- [[zh/Agents/site-url-constant-is-not-proof-the-host-resolves|site-url-constant-is-not-proof-the-host-resolves]]
- [[zh/Agents/npm-ci-eperm-inside-the-command-sandbox|npm-ci-eperm-inside-the-command-sandbox]]
- [[zh/Agents/git-add-multi-pathspec-fails-atomically|git-add-multi-pathspec-fails-atomically]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]
- [[zh/Glossary/DNS|DNS]] · [[zh/Glossary/SEO|SEO]] · [[zh/Glossary/PR|PR]]
