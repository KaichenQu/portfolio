---
type: agent-lesson
date: 2026-12-25
tags: [deploy, llm, health-check, ops]
aliases: [green deploy bot cannot answer, health check passes but model rejected, LLM service fails after deploy, codex login status not enough]
---
# Probe every routed model with a real request after deploy

**Mistake**: a weekly deploy of a Feishu Codex bot reported `deployed` with green container health, matching source digests, a passing health script and `codex login status` showing logged in, while the bot rejected its default main model and its large model with `model is not supported when using Codex with a ChatGPT account`.

**Root cause**: the account's paid subscription had lapsed to `free`, so the server stopped offering the two larger models. Neither the deploy readiness check nor the health script ever sent a real prompt to a model, so a valid login on a downgraded plan passed every check.

**Rule going forward**:
- In deploy readiness checks and health scripts for any model-backed bot or service, send one minimal real completion request per routed model through the same wrapper production uses and require a reply.
- Do not treat container health, source digest match, or `login status` alone as proof that requests will be served.
- If a model fails right after a deploy, check the server-returned model list and account plan claim before rolling back, so an account or upstream entitlement failure does not trigger a pointless restart.

**Source**: ▒▒▒▒▒▒▒▒
