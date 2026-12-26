---
type: case-debug
date: 2026-07-08
tags: [debug, infra, auth]
aliases: [拿不到登录 token, 浏览器里找不到 cookie, 读错 Chrome 配置目录, 正则过滤掉 Default]
status: open
---
# TradingView 的 auth_token 提不出来，原因是它已经脱离了 cookie

PriceAction-AB 里有个 Python 辅助进程，负责连 TradingView 的实时行情。它登录靠的是 `auth_token`，从本地浏览器的 cookie 里读出来。这次要写个独立脚本做同样的事，结果换哪个浏览器、哪个用户配置都读不到它。

原因是 TradingView 已经不把这个 token 存成 cookie 了，只在登录请求的响应里给一次，网页拿到以后就放在内存里。查的过程中，干活的 agent 还翻错了 Chrome 的用户配置，因为它自己写的过滤条件把对的那个滤掉了。脚本已经删掉，项目里真正的提取代码还没修，眼下只能手动抓 token。

![第一次查询读错了 Chrome 用户配置，换到对的配置后有登录 cookie，但没有 auth_token。](../../Diagrams/2026-07-08-tradingview-auth-token-no-longer-a-cookie.cookie-assumption.svg)

## 现象

脚本试了四个浏览器，什么都没拿到：

```
[tv-repin] Firefox: Could not find Firefox profile directory
[tv-repin] Edge: Failed to find cookies for Edge browser
[tv-repin] no auth_token found in any browser's tradingview.com cookies...
```

输出里没提 Chrome 和 Safari，因为这两个没出错。它们的 cookie 都能正常读出来，只是里面没有 `auth_token`。

## 两次弯路

agent 先猜是没登录。它列了 Chrome 的用户配置，只列出来一个，里面没有 TradingView 的 cookie，Safari 里也没有，于是它断定这两个浏览器都没登录过 TradingView，让我重新登录。我把 Chrome 开发者工具里的 cookie 表贴给了它。从表里看我明明还登录着，所以它猜「没登录」是猜错了，不过表里确实没有 `auth_token`。

接着 agent 又读了一遍同一个配置，还是 0 条，跟我刚贴的表对不上。这时它怀疑新版 Chrome 换了加密方式，提取用的库解不开了，差点把问题算到这个库头上。

我问它那个配置是哪里来的，这才找到真正的毛病。当初列配置用的是这条命令：

```bash
ls "$HOME/Library/Application Support/Google/Chrome" | grep -iE "^default$|^profile"
```

这台机器的 `ls` 会在目录名后面加斜线，而正则要求 default 后面就是行尾，所以 `Default/` 匹配不上，没有任何提示就丢掉了。Chrome 其实有 4 个用户配置，它自己的状态文件里写着，最近用的是 Default。agent 一直在读的那个，属于另一个账号。

改从 Default 读，一次拿到 4742 个 cookie，TradingView 的那几条跟我在开发者工具里看到的一致，所以提取库从来没坏过。同时也确认了，就算配置选对，里面还是没有 `auth_token`。

## 根因

这样就只剩两种可能，要么 TradingView 停用了这个 cookie，要么它只在登录那一下出现，从来不保存。我在浏览器控制台里给网页的网络请求挂了钩子，等登录响应回来的时候直接读：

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

token 只在登录响应的正文里出现一次。网页把它放在内存里，不写进 cookie，浏览器的 local storage 和 session storage 查下来也都是空的。所以凡是靠读浏览器 cookie 的办法都拿不到，换浏览器、换配置、换加密方式都没用。是 TradingView 的服务端改了，本地环境没有问题。

## 修复

独立脚本删掉了。它原样照搬了项目里的提取代码，两边都以为 token 存在 cookie 里，现在知道不是这样，留着它只会误导下一次排查。

项目自己的提取代码还没修。它其实一直都读不到 token，所以部署出去的那个进程很可能一直在匿名模式下跑，没人发现。这一轮只查清了原因，留了个手动办法：先退出，再登录，用上面的钩子抓登录响应。自动提取要另外找时间重写。

## 经验

本地查出来是空的，先确认读的是不是自己以为的那个地方，再怀疑数据存不存在，最后才怀疑工具。这次 agent 把顺序走反了，多绕了两圈。

过滤的时候悄悄丢掉内容，比直接报错更危险，因为人看不出结果缺了一截，照样会放心下结论。这次就因为目录名末尾多了斜线，唯一该看的那个配置没有列出来。

脚本要是依赖别人网站上的某个字段或者 cookie，对方一改实现，脚本就不能用了。以后我会隔段时间拿真实的浏览器流量核对一遍，不能只信写脚本那天看到的情况。

下次再碰到 token 应该在浏览器里、cookie 里却找不到，我会直接去看网络流量，趁服务端把它传回来的时候读出来，就不用猜网页把它存到哪里去了。

## 参考

- 项目里还没重写的提取代码：`src/kairotrade_pa/data_sources/tradingview_feed.py` 的 `_extract_browser_token` 和 `_ensure_token`
- 提取 cookie 用的库：`browser_cookie3`
- token 出现的位置：URL 包含 `signin` 的请求，JSON 响应里的 `data.user.auth_token`
- 查 Chrome 正在用哪个配置：Chrome 的 `Local State` 文件里的 `["profile"]["last_used"]`

## 相关

- [[zh/Glossary/JWT|JWT]]
- [[zh/Agents/grep-anchor-vs-ls-trailing-slash|grep-anchor-vs-ls-trailing-slash]]
