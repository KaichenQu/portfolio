---
type: case-debug
date: 2026-08-13
tags: [debug, infra, docker, kimi, lark]
aliases: [Lark bot cannot read images, attachments unreadable to bot, PreToolUse hook blocks attachments, ReadMediaFile blocked, guard rule too broad]
status: solved
publish: true
---
# Posting an image to a Feishu group, kimi says "the media directory is off limits to my runtime", and the root cause is my own blanket guard rule

I posted a screenshot to a Feishu group, and the bot there replied that it couldn't view the image because the folder holding attachments was unreadable from its runtime. Plain text worked fine, and document attachments failed the same way. The reply is misleading, because it sounds like a sandbox or a container mount problem.

What stopped it was a rule I wrote. Every tool the bot calls goes through a guard script first, and one of my rules shut off the whole folder tree where the encrypted keys are kept, which is also where chat attachments are saved. The fix lets read-only tools open the attachment folder and nothing else in that tree. Tested inside the container, the guard now lets a real attachment through and still blocks the key store.

## Investigation

The bot is made of two parts: a bridge that receives Feishu messages and saves attachments, and an AI agent, kimi, that answers them. Both run in a Docker container. I also run the same bridge locally with Claude as the agent, and I looked at that one first.

File permissions were fine, since everything in the attachment folder was readable. Then I took two detours:

- I thought I'd hit a limit on which folders Claude Code may read, because there's a known issue of that shape. But Claude opened a local attachment without trouble, and so had every image read in four earlier sessions.
- I suspected the file extension, because a few attachments had been saved with a generic one. Those turned out to be slide decks, and the images had been JPEGs all along.

Both checks were on the local bridge, and the error came from the one in the container. The guard there writes a log, and the log had the answer:

```
2026-08-11T08:33:17Z  blocked: ... off limits
  tool_name:"ReadMediaFile"  path:"/data/lark-channel/profiles/team/media/c5698cbe….jpg"
2026-08-13T19:15:53Z  blocked: ... off limits
  tool_name:"Bash"  command:"file /data/lark-channel/profiles/team/media/54b2e413….jpg"
```

The last entry matches the image I had just sent. The agent tried to identify the file with a shell command, got blocked and gave up. Two days earlier it had gone further. After a blocked shell command it switched within 12 seconds to the correct tool for opening images, and the guard blocked that too.

## Cause

One rule matched any path containing the name of the bridge's folder:

```sh
case "$P" in
  *lark-channel*)
    block "blocked: /data/lark-channel is the bridge's encrypted keystore, ..." ;;
```

The attachment folder sits inside that tree, so it was shut off along with the keys.

The rule hadn't always done this. Before 2026-08-10 the guard only saw shell commands, so file reads never passed through it and images could be viewed. The day it was widened to cover the file tools as well, rules written for shell commands started applying to single file paths, and nobody reviewed them again.

There was also a gap in the script. The pattern that decides which tools the guard sees matches part of a name, so the image tool came in, but the script had no branch for it and it fell through to the catch-all rule.

```mermaid
flowchart TB
    A["Feishu group<br/>image posted"] --> B["bridge downloads to<br/>/data/lark-channel/profiles/team/media/"]
    B --> C["absolute path handed<br/>to kimi in the prompt"]
    C --> D["kimi calls ReadMediaFile"]
    D --> E["PreToolUse hook<br/>kimi-guard.sh"]
    E --> F["rule *lark-channel*<br/>exit 2"]
    F --> G["stderr returned to the model<br/>as the tool result"]
    G --> H["kimi paraphrases it as<br/>runtime cannot read it"]
    classDef bad fill:#c0392b,color:#fff,stroke:#922
    class F bad
```

## Fix

I added the image tool to the branch of the script that handles file tools, and gave the two read-only tools an exemption:

```sh
case "$TOOL:$P" in
  Read:*/lark-channel/profiles/*/media/*|ReadMediaFile:*/lark-channel/profiles/*/media/*)
    case "$P" in *..*) ;; *) exit 0 ;; esac ;;
esac
```

Paths that climb out of the folder with two dots are still blocked, and so is writing. Shell commands still can't touch the tree at all, because a shell can run anything and you can't contain that by analysing strings. The block message now names the tool to use instead, since the agent tends to try a shell command first and drops the whole attempt once it reads "off limits". The agent's own instructions still said the whole tree was off limits, so I added the exception there too, otherwise it may read them and not even try.

While I was there I checked whether anything in the container needed cleaning up.

| Folder | Growth | Cap |
| --- | --- | --- |
| Attachments | 1.2 MB in 6 days | 512 MB, enforced by the bridge |
| Agent sessions | 13 MB in 5 days | none |

Attachments have a size cap but no age limit, because the expiry time in the bridge's config is read once and never used. I left that alone, since the disk isn't under pressure and an age limit would only make yesterday's image unreadable. Sessions were never reclaimed, so the container now deletes those older than 30 days when it starts. By that age a session can't be resumed anyway.

## Lessons

When an agent says it has no permission to read something, read the guard's log before believing the wording. The sentence is the agent's paraphrase, and the log has the tool and its full input. Next time I'll go straight there. See [[check-hook-logs-when-an-agent-claims-no-permission]].

List a folder tree before writing a rule that blocks all of it. By matching on part of a path I treated everything under it as sensitive, and a cache sharing a home folder with credentials is common.

Widening the set of tools a guard covers changes what its existing rules mean. A rule written for shell command strings reaches something entirely different when it's applied to a single file path.

A name pattern without anchors pulls in tools you didn't expect. Here `Read` also matched `ReadMediaFile`, and because the script then went by exact names, the tool came in and no branch took it.

## References

- Commits: `fff71f0` and `bbbfd21`
- The guard: `kimi-guard.sh`, a PreToolUse hook registered in kimi's `config.toml`, logging to `/data/kimi-guard.log`
- The widened matcher: from `Bash` to `Bash|Edit|Write|Read`
- The bridge: `lark-channel-bridge`, with attachments in `profiles/<profile>/media/`
- The Claude Code issue I suspected first: `anthropics/claude-code#29013`

## Related

- [[widening-a-hook-matcher-revisits-every-rule]]
- [[verify-hooks-fire-before-trusting-them]]
- [[check-hook-logs-when-an-agent-claims-no-permission]]
- [[TTL]]
- [[GC]]
- [[2026-07-07-unifying-dual-account-claude-config]]
