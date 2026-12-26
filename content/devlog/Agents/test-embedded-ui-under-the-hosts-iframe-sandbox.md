---
type: agent-lesson
date: 2026-12-26
tags: [frontend, playwright, security, iframe]
aliases: [button does nothing inside iframe, form submit blocked by sandbox, plugin panel works locally but not when embedded, allow-forms missing]
---
# Test embedded UI under the host's iframe sandbox

**Mistake**: a plugin panel's test suite loaded the panel into an ordinary top-level page and passed 229 + 30 + 29 checks, then clicking submit in the live new-folder form did nothing because the host framed the panel with `sandbox="allow-scripts"` (no `allow-forms`).

**Root cause**: without `allow-forms`, the browser blocks `<form>` submission before the `submit` event fires, so `form.onsubmit` never runs. The top-level test page had no sandbox and hid the failure.

**Rule going forward**:
- Read the host's iframe `sandbox` attribute (or `Content-Security-Policy`) before writing the first test, and serve the test page with the matching `Content-Security-Policy: sandbox ...` header.
- Avoid `<form>` submission, `alert`/`confirm`, popups, and `localStorage`/IndexedDB unless the host's sandbox list explicitly permits them; wire button clicks and `Enter` (guarding `e.isComposing`) directly.
- When a sandboxed test page with an opaque origin fetches `127.0.0.1` in Chromium and hits `LocalNetworkAccessPermissionDenied`, pass `--disable-features=LocalNetworkAccessChecks` to the test browser rather than dropping the sandbox header.

**Source**: ▒▒▒▒▒▒▒▒
