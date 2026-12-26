---
type: agent-lesson
date: 2026-12-26
tags: [frontend, playwright, security, iframe]
aliases: [iframe 里按钮点了没反应, 表单提交被沙箱拦掉, 插件面板本地能用嵌进去不行, 缺 allow-forms]
---
# 嵌在沙箱 iframe 里的界面必须在同一沙箱下测

**错误**：插件面板的测试把页面加载在普通顶层页面里，229 + 30 + 29 项检查全绿；上线后新建文件夹的表单点提交毫无反应，因为宿主 iframe 写的是 `sandbox="allow-scripts"`，没有 `allow-forms`。

**根因**：没有 `allow-forms` 时，浏览器在 `submit` 事件触发前就拦掉了 `<form>` 提交，`form.onsubmit` 不会执行。顶层测试页没有沙箱，把这个问题藏住了。

**以后的规则**：
- 写第一个测试前先读宿主 iframe 的 `sandbox` 属性（或 `Content-Security-Policy`），测试页响应头加上同样的 `Content-Security-Policy: sandbox ...`。
- 除非宿主的沙箱列表明确放行，否则不要依赖 `<form>` 提交、`alert`/`confirm`、弹窗以及 `localStorage`/IndexedDB；用按钮点击和输入框回车（避开 `e.isComposing`）直接触发操作。
- 沙箱测试页的不透明源请求 `127.0.0.1` 撞上 Chromium 的 `LocalNetworkAccessPermissionDenied` 时，给测试浏览器加 `--disable-features=LocalNetworkAccessChecks`，不要去掉沙箱头。

**来源**：▒▒▒▒▒▒▒▒
