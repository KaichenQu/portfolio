---
type: agent-lesson
date: 2026-12-31
tags: [infra, security, credentials, ssh, rsync]
aliases: [decide credential scope before writing to host, full-access token on public server, pull queue instead of host token, public host holds no tracker credential]
---
# Decide credential scope before writing a token to a host

**Mistake**: during go-live of a public review service, an agent session minted a `full`-scope personal access token for the owner's Multica account and wrote it into the Hong Kong host's config eight minutes before the owner answered the scope question (asking to look for a narrower way first). The full-access token remained on the internet-facing box from 10:12 to about 14:55 PST until a pull-queue replacement was built, deployed, and verified.

**Root cause**: treating token creation as a routine deployment step without first checking what scopes the target service actually supports and what a leak from a public host would expose. Multica v0.19.1 personal access tokens only support `full`, `mcp:read`, and `mcp:write`, and only `full` reaches the REST endpoints the service called, so minting a personal token silently gave a brand-new internet-facing container everything the owner's account can do in the workspace.

**Rule going forward**:
- Before creating or writing any credential to a host, state its exact scope, what a leak from that host could do, and wait for a decision.
- Look first for an architecture where the public host holds no upstream credential at all: the public service writes clicks or jobs into a queue, and a trusted machine pulls them over a restricted channel, re-validates every entry as untrusted input, and calls the upstream API with its own sign-in.

**Source**: ▒▒▒▒▒▒▒▒
