---
type: case-debug
date: 2026-07-08
tags: [debug, infra, auth]
aliases: [拿不到登录 token, 浏览器里找不到 cookie, 读错 Chrome 配置目录, 正则过滤掉 Default]
status: open
---
# TradingView 的 auth_token 提不出来，原因是它已经脱离了 cookie

## 现象

`al-brooks-realtime`（PriceAction-AB）的 Python sidecar（`src/kairotrade_pa/data_sources/tradingview_feed.py`）用 `browser_cookie3` 从本地浏览器取 `auth_token` cookie，拿它连 TradingView 实时行情。要写个独立脚本复现这段逻辑，结果换哪个浏览器、哪个 profile 都取不到 `auth_token`。

查到最后，是 TradingView 已经不把 `auth_token` 写成 cookie 了，它只在登录接口的响应里出现一次。中间 agent 还因为自己的正则滤掉了 `Default` 目录，查错过账号。脚本删掉了，项目里真正的提取路径还没修。

![第一次查询落在错误的 Chrome 配置中，正确配置含有登录会话 Cookie，但没有 auth_token。](../../Diagrams/2026-07-08-tradingview-auth-token-no-longer-a-cookie.cookie-assumption.svg)

## 复现

```bash
.venv/bin/python3 scripts/tv-repin.py
```

```
[tv-repin] Firefox: Could not find Firefox profile directory
[tv-repin] Edge: Failed to find cookies for Edge browser
[tv-repin] no auth_token found in any browser's tradingview.com cookies...
```

Chrome 和 Safari 两个分支都没报错，也没打印匹配项。两边的 cookie 存储都能正常打开，只是里面没有这个名字。

## 排查过程

1. agent 先猜是没登录，列了一下 Chrome 的 profile 目录：

   ```bash
   ls "$HOME/Library/Application Support/Google/Chrome" | grep -iE "^default$|^profile"
   ```

   只返回了 `Profile 3/`。它以为那就是正在用的 profile，查了里面的 cookie 存储，`tradingview.com` 下 0 条记录，Safari 也是 0 条。于是它下结论说「这台机器的两个浏览器都没登录过 TradingView」，让我重新登录确认。

2. 我从 DevTools 里把完整的 `document.cookie` 和 Application 面板的 cookie 表贴给了它。会话明明是活的（有 `sessionid`、`sessionid_sign` 和一堆分析 cookie），表里也确实没有 `auth_token`。所以第 1 步「没登录」的判断是错的，读不到 token 这个现象是碰巧说中了，原因完全找错了。

3. 接下来它要用 Playwright 验证会话状态，得先把这些 cookie 写进浏览器上下文。它用 `browser_cookie3` 再从 `Profile 3` 取 `tradingview.com` cookie，结果还是 0 条，跟我刚贴的表对不上。这时它误以为新版 Chrome 换了应用绑定加密、`browser_cookie3` 解不开了，差点把问题归到提取工具上。

4. 我问它 `Profile 3` 是哪里来的。回头看第 1 步的命令才发现，这台机器的 `ls` 会在目录名末尾加 `/`，跟 `eza`、`lsd` 的输出一样，而正则写的是 `^default$`。锚定了行尾，`Default/` 就匹配不上 `^default$`，过滤器悄悄把 `Default` 那行筛掉了，只剩下 `Profile 3`。profile 从来就不止一个，是 agent 自己的正则把该看的那个滤掉了。

   不加过滤再查：

   ```bash
   ls "$HOME/Library/Application Support/Google/Chrome" | grep -iE "default|profile|guest"
   ```

   这回 4 个 profile 全列出来了。看 Chrome 自己的 `Local State` 就知道当前用的是哪个：

   ```python
   json.load(open(".../Chrome/Local State"))["profile"]["last_used"]
   # -> "Default"
   ```

   `Profile 3` 属于另一个完全不同的账号（「evenness.rocks」），前面所有测试查的都是错的账号。

5. 改从 `Default` 提取，一次拿到 4742 个 cookie，`tradingview.com` 的条目跟我在 DevTools 里看到的完全一致（`sessionid`、`sessionid_sign`、`device_t`、`tv_ecuid` 等）。第 3 步的加密猜测可以排除了，提取器一直没坏，只是之前指错了账号。同时另一半事实也确认了，选对 profile 以后，里面还是没有 `auth_token`。

6. 「没登录」和「工具坏了」都排除以后，只剩两种可能，要么 TradingView 停用了这个 cookie，要么它只在登录那一瞬间出现，从不落盘。我直接在 DevTools 控制台给 XHR 挂钩子，拦截 URL 包含 `signin` 的请求：

   ```js
   const _send = XMLHttpRequest.prototype.send;
   XMLHttpRequest.prototype.send = function() {
     this.addEventListener("load", function() {
       if (this._url.includes("signin")) {
         const data = JSON.parse(this.responseText);
         const token = data?.user?.auth_token;
         if (token) console.log("[CAPTURED] auth_token:", token);
       }
     });
     return _send.apply(this, arguments);
   };
   ```

   `Object.keys(localStorage)` 和 `Object.keys(sessionStorage)` 返回的也都是空数组。

## 根因

TradingView 不再把 `auth_token` 写成 cookie 了。它只在登录接口（URL 包含 `signin`）的 JSON 响应里出现一次，字段是 `data.user.auth_token`，前端只把它放在内存里，不写 cookie，也不写 `localStorage` 或 `sessionStorage`。所以凡是靠读浏览器 cookie 存储的方案全都拿不到，`browser_cookie3`、项目里的 `tradingview_feed.py`、已经删掉的 `scripts/tv-repin.py` 都一样，换浏览器、profile 或加密方案也没用。变的是 TradingView 服务端的行为，本地环境没出问题。

「没登录」和「提取器坏了」这两次弯路，犯的其实是同一个错，本地读出来是空的，先去怀疑数据源或者工具，没先核对读的是不是该读的身份和路径。带锚点的 `grep` 又因为末尾那个斜线悄无声息吞掉一行。静默过滤比直接报错危险，因为人很容易拿着缺了一截的结果下定论。

## 修复

`scripts/tv-repin.py` 删掉了（没提交过，直接从磁盘删除）。它照搬了 `tradingview_feed.py::_extract_browser_token()`，前提已经被推翻，给不出正确结果，留着只会误导下次排查。

`tradingview_feed.py` 里的提取路径（`_extract_browser_token` / `_ensure_token`）还没修。这条路径其实一直拿不到 token，部署的 sidecar 很可能一直在匿名模式下跑，没人发现。这轮只查清了根因，留了个手动办法，先退出再登录，用控制台钩子抓 `signin` 响应。自动提取留到下一次专门重写。

## 经验

本地提取或者查询返回空的时候，应该先确认读的是不是自己以为的目标，再怀疑数据存不存在，最后才怀疑工具。这次 agent 把顺序走反了，多绕了两圈。

脚本依赖第三方网站的某个字段或者 cookie，能不能一直用就看它的实现细节变不变，所以以后我会隔段时间用真实的浏览器流量（DevTools Network/Console）核对一遍，不能只信写脚本那天看到的情况。

给 XHR 挂钩子看响应体，比翻 cookie 表直接，不用猜数据落进了哪种存储，盯住它经过的地方就行。下次遇到某个 token「应该在客户端某处」，可 cookie、`localStorage`、`sessionStorage` 里都找不到，我会直接抓流量，省得逐个排除。

## 相关

- [[zh/Glossary/JWT|JWT]]
- [[zh/Agents/grep-anchor-vs-ls-trailing-slash|grep-anchor-vs-ls-trailing-slash]]
