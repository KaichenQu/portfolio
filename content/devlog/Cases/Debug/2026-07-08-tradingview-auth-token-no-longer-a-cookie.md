---
type: case-debug
date: 2026-07-08
tags: [debug, infra, auth]
aliases: [cannot grab login token, browser cookie3 returns nothing, wrong Chrome profile, ls trailing slash breaks grep]
status: open
publish: true
---
# TradingView's auth_token can no longer be extracted: the tool isn't broken, it stopped being a cookie

## Symptom

In `al-brooks-realtime` (PriceAction-AB), the Python sidecar (`src/kairotrade_pa/data_sources/tradingview_feed.py`) authenticates against TradingView's realtime feed using an `auth_token` cookie pulled out of the local browser with `browser_cookie3`. The job was a standalone script that reproduced that logic, but no browser and no profile would give up an `auth_token`.

It turned out TradingView no longer writes `auth_token` as a cookie at all, and only returns it once in the login response. On the way there the agent also checked the wrong account, because its own regex had filtered out the `Default` directory. The script is gone, but the real extraction path in the project still isn't fixed.

![The first empty lookup used the wrong Chrome profile, while the correct profile contained the signed-in session cookies but no auth_token.](../../Diagrams/2026-07-08-tradingview-auth-token-no-longer-a-cookie.cookie-assumption.svg)

## Reproduction

```bash
.venv/bin/python3 scripts/tv-repin.py
```

```
[tv-repin] Firefox: Could not find Firefox profile directory
[tv-repin] Edge: Failed to find cookies for Edge browser
[tv-repin] no auth_token found in any browser's tradingview.com cookies...
```

The Chrome and Safari branches raise nothing and print no hit either. Both cookie stores opened fine and simply contain no cookie by that name.

## Investigation timeline

1. The agent's first guess was that nobody had logged in, so it listed Chrome's profile directories:

   ```bash
   ls "$HOME/Library/Application Support/Google/Chrome" | grep -iE "^default$|^profile"
   ```

   One line came back, `Profile 3/`. It took that for the profile in use, checked its cookie store, and found zero records under `tradingview.com`. Safari had zero too. It concluded that "neither browser on this machine has ever logged into TradingView" and asked me to log in again and confirm.

2. I pasted it the full `document.cookie` and the Application panel's cookie table out of DevTools. The session was clearly live (`sessionid`, `sessionid_sign`, plus a pile of analytics cookies), and there was no `auth_token` in the table at all. So step 1's "not logged in" verdict was wrong. It had the symptom right by luck, that the token couldn't be read, and had the cause completely wrong.

3. Verifying the session state under Playwright meant getting those cookies into a browser context first. The agent extracted the `tradingview.com` cookies from `Profile 3` with `browser_cookie3` again and got zero again, which contradicted the table I'd just pasted. At this point it wrongly suspected that recent Chrome versions had moved to app-bound encryption and `browser_cookie3` could no longer decrypt, so it was about to blame the extraction tool.

4. I asked where `Profile 3` had come from. Going back to step 1's command exposed the real problem. `ls` in this environment appends a trailing `/` to directory names (an `eza`/`lsd`-style output format), and the pattern was `^default$`. With the end anchored, `Default/` can't match `^default$`, so the `Default` line was silently filtered out and only `Profile 3` survived. There had never been just one profile. The agent's own regex had discarded the one that mattered.

   Without the filter:

   ```bash
   ls "$HOME/Library/Application Support/Google/Chrome" | grep -iE "default|profile|guest"
   ```

   All four profiles show up. Chrome's own `Local State` file settles which one is live:

   ```python
   json.load(open(".../Chrome/Local State"))["profile"]["last_used"]
   # -> "Default"
   ```

   `Profile 3` belongs to an entirely different account ("evenness.rocks"), so every test so far had run against the wrong identity.

5. Extracting from `Default` got 4742 cookies in one pass, and the `tradingview.com` set matched exactly what I was looking at in DevTools (`sessionid`, `sessionid_sign`, `device_t`, `tv_ecuid`, …). That killed step 3's encryption theory, since the extractor had never been broken and had just been pointed at the wrong identity. It also confirmed the other half, that even with the right profile there's no `auth_token`.

6. With "not logged in" and "the tool is broken" both gone, two possibilities were left. Either TradingView retired the cookie, or it appears only for a moment at login and is never persisted. I hooked every XHR whose URL contains `signin`, straight from the DevTools console:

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

   `Object.keys(localStorage)` and `Object.keys(sessionStorage)` were both empty arrays.

## Root cause

TradingView no longer writes `auth_token` as a cookie. It comes back exactly once, as `data.user.auth_token` in the JSON body of the login endpoint (URL contains `signin`), and the frontend holds it in memory without ever persisting it to a cookie, to `localStorage`, or to `sessionStorage`. So anything built on reading a browser cookie store is guaranteed to come up empty, whether that's `browser_cookie3`, this project's `tradingview_feed.py` or the now-deleted `scripts/tv-repin.py`, and regardless of browser, profile, or encryption scheme. What changed is TradingView's server-side behaviour, and nothing about the local environment is at fault.

The two detours, "not logged in" and "the extractor is broken", were the same mistake. A local read came back empty, and the first instinct was to doubt the data source or the tool before checking that the identity or path being read was the intended one. On top of that, the anchored `grep` silently swallowed a line because of this environment's trailing slash. Silent filtering is more dangerous than an error, because it lets you draw confident conclusions from a truncated result.

## Fix

`scripts/tv-repin.py` is deleted (it was never committed, so it came straight off disk). It was a faithful copy of `tradingview_feed.py::_extract_browser_token()`, the assumption behind it had been disproven, it couldn't produce a correct result, and leaving it around would only mislead the next investigation.

The real extraction path in `tradingview_feed.py` (`_extract_browser_token`/`_ensure_token`) is not fixed. It has effectively been running empty this whole time, which means the deployed sidecar is very likely stuck in anonymous mode with nobody noticing. This round only pinned down the root cause and left a manual fallback, which is to log out, log back in, and capture the `signin` response with the console hook. Rewriting the automation is left for a dedicated pass.

## Lessons

When a local extraction or query returns empty, the order should be to confirm that you're reading what you think you're reading, then doubt whether the target data exists, and only then doubt the tool. This time the agent ran it backwards, and it cost two detours.

A script that depends on some field or cookie on a third-party site only works while their implementation detail holds, so I'd re-check that against real browser traffic (DevTools Network/Console) from time to time and not trust what was observed on the day the script was written.

Hooking XHR to read the response body was more direct than digging through cookie tables, because there's no guessing which storage the value lands in when you intercept it on the way through. Next time a token "should be somewhere on the client" but isn't in cookies, `localStorage` or `sessionStorage`, I'll go straight to the traffic and skip eliminating the three stores one at a time.

## Related

- [[JWT]]
- [[grep-anchor-vs-ls-trailing-slash]]
