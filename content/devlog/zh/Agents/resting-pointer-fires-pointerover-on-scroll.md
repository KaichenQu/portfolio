---
type: agent-lesson
date: 2026-12-27
tags: [frontend, playwright, pointer, testing]
aliases: [滚动触发 pointerover, 静止鼠标暂停动画, 悬停误触, 浏览器测试鼠标停留]
---
# 页面滚过静止鼠标时会触发 pointerover

**错误**：首页浏览器检查在手机窗口下 5 次全失败（专项复跑 40 次全失败），因为动画图从未开始第一轮循环。前面一步点过页头菜单链接，鼠标停在原地没动，后面滚动把动画图滚到屏幕中央时，图里的节点正好滑到静止鼠标下面，触发 `pointerover` 把循环按停了。这个隐患从脚本写出来就一直存在，直到菜单从七个链接缩成两个、把鼠标停留的纵向位置挪到节点落点上才暴露出来。

**根因**：只要页面滚动或布局变化把元素送到静止鼠标下方，浏览器就会派发 `pointerover`（WebKit 还会派发 `pointermove`）。把 `pointerover` 直接当成用户主动悬停，就会在用户没动鼠标时误触暂停或高亮。靠 `movementX` / `movementY` 过滤在 Playwright 的 WebKit 下也不成立，因为合成移动的增量会报 `0`。

**以后的规则**：
- 悬停暂停或悬停触发的逻辑，要用真实坐标变化来把关：在 `pointermove` 里记下上一次 `(clientX, clientY)`，只有坐标真的变了才算用户在指。
- 元素滚离鼠标下方或指针移出时，要及时释放悬停状态。
- 给滚动触发的界面写浏览器检查时，同时测鼠标静止停在落点和主动移上去两种情况，别靠前面步骤碰巧把鼠标停在哪来撞运气。

**来源**：[[zh/Cases/Design/2026-12-27-hand-written-site-moved-to-astro-with-a-pixel-diff-as-the-referee|2026-12-27-hand-written-site-moved-to-astro-with-a-pixel-diff-as-the-referee]]
