---
type: case-debug
date: 2026-07-08
tags: [debug, infra, auth]
aliases: [cannot grab login token, browser cookie3 returns nothing, wrong Chrome profile, ls trailing slash breaks grep]
status: open
publish: true
---
# TradingView's auth_token can no longer be extracted: the tool isn't broken, it stopped being a cookie

PriceAction-AB has a Python helper process that connects to TradingView's realtime feed. To log in, it reads a token called `auth_token` out of the local browser's cookies. The job was a standalone script that did the same thing, but no browser and no profile would give up the token.

The cause is that TradingView no longer stores the token as a cookie. It sends it once, in the response to the login request, and the page only keeps it in memory. On the way there the agent doing the work also searched the wrong Chrome profile, because its own filter had hidden the right one. The script is deleted, but the project's real extraction code still isn't fixed, and for now the token can only be captured by hand.

![The first empty lookup read the wrong Chrome profile, and the right profile held the login cookies but no auth_token.](../../Diagrams/2026-07-08-tradingview-auth-token-no-longer-a-cookie.cookie-assumption.svg)

## Symptom

The script tried four browsers and came back with nothing:

```
[tv-repin] Firefox: Could not find Firefox profile directory
[tv-repin] Edge: Failed to find cookies for Edge browser
[tv-repin] no auth_token found in any browser's tradingview.com cookies...
```

Chrome and Safari don't appear in that output because nothing went wrong with them. Both cookie stores opened fine and simply had no cookie by that name.

## Two wrong turns

The agent's first guess was that nobody had logged in. It listed Chrome's profiles, got a single one back, and found no TradingView cookies in it. Safari had none either, so it concluded that neither browser had ever logged into TradingView and asked me to log in again. I pasted it the cookie table from Chrome's developer tools. The session was clearly live, so "not logged in" was wrong, but the table really had no `auth_token` in it.

The agent then read the same profile again and got zero cookies again, which contradicted the table I'd just pasted. Now it suspected that recent Chrome versions encrypt cookies in a way the extraction library can't read, and it was about to blame the library.

I asked where that profile had come from, and that exposed the real problem. This was the command that had listed the profiles:

```bash
ls "$HOME/Library/Application Support/Google/Chrome" | grep -iE "^default$|^profile"
```

On this machine `ls` puts a slash after every directory name. The pattern wants the line to end right after "default", so `Default/` didn't match and was dropped without a word. Chrome had four profiles, and its own state file named Default as the last one used. The profile the agent had been reading belonged to a different account.

Reading from Default gave 4742 cookies in one pass, and the TradingView ones matched what I saw in the developer tools. So the extraction library had never been broken. It also confirmed the other half, that even the right profile has no `auth_token`.

## Cause

That left two possibilities. Either TradingView had retired the cookie, or it only appears for a moment at login and is never saved. I put a hook on the page's network requests from the browser console, to read the login response as it came in:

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

The token comes back exactly once, in the body of the login response. The page holds it in memory and never writes it to a cookie, and the browser's local storage and session storage were both empty too. So anything that reads a browser's cookie store will come up empty, whatever the browser, the profile or the encryption. What changed is TradingView's server, and nothing on the local machine is at fault.

## Fix

The standalone script is deleted. It copied the project's extraction code faithfully, the assumption behind both had been disproven, and leaving it around would only mislead the next investigation.

The project's own extraction code is not fixed. It has been coming up empty this whole time, so the deployed helper is very likely running in anonymous mode without anyone noticing. This round only found the cause and left a manual fallback, which is to log out, log back in, and capture the login response with the hook above. Rewriting the automatic extraction is left for a dedicated pass.

## Lessons

When a local lookup comes back empty, first confirm that it's reading what you think it's reading, then doubt whether the data exists, and only then doubt the tool. This time the agent went through that in reverse, and it cost two detours.

A filter that drops lines silently is more dangerous than an error, because it lets you draw confident conclusions from a cut-off result. Here one trailing slash hid the only profile that mattered.

A script that depends on a field or cookie on someone else's site works only as long as their implementation stays the same. I'd re-check it against real browser traffic from time to time, and not trust what was seen on the day it was written.

When a token should be somewhere in the browser but isn't in the cookies, I'll go straight to the network traffic. Intercepting the value on its way in means not having to guess where it gets stored.

## References

- The project's extraction code, still to be rewritten: `_extract_browser_token` and `_ensure_token` in `src/kairotrade_pa/data_sources/tradingview_feed.py`
- The extraction library: `browser_cookie3`
- Where the token arrives: `data.user.auth_token` in the JSON response of the request whose URL contains `signin`
- Which Chrome profile is in use: `["profile"]["last_used"]` in Chrome's `Local State` file

## Related

- [[JWT]]
- [[grep-anchor-vs-ls-trailing-slash]]
