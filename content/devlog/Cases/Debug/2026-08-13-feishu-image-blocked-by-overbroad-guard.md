---
type: case-debug
date: 2026-08-13
tags: [debug, infra, docker, kimi, lark]
aliases: [Lark bot cannot read images, attachments unreadable to bot, PreToolUse hook blocks attachments, ReadMediaFile blocked, guard rule too broad]
status: solved
publish: true
---
# Posting an image to a Feishu group, kimi says "the media directory is off limits to my runtime", and the root cause is my own blanket guard rule

## Symptom

I posted a screenshot to a Feishu group and the bot replied:

> Sorry, I can't view this image — the media directory where the bridge stores attachments is unreadable from my runtime, so the image content never reaches me. Please send it another way: if the image is text, paste or type the text directly.

That reply is really misleading, because it sounds like a sandbox or container mount problem. What actually happened is that a guard rule I wrote was too broad, one substring rule that shut off the whole tree holding both the keystore and the attachments. The fix was a narrow exemption so read-only tools can open the media directory.

## Reproduction

Send any image to `lark-team-bot` (lark-channel-bridge plus kimi, running in docker) and it happens every time. Plain text works fine, and `.md` attachments are just as unreadable.

## Investigation timeline

1. I started by finding where attachments actually live, and `lark-channel-bridge`'s README has a table of state directories:

   ```bash
   grep -n -A8 "附件" /opt/homebrew/lib/node_modules/lark-channel-bridge/README.zh.md
   ```

   `README.zh.md:232` names `~/.lark-channel/profiles/<profile>/media/` as the attachment cache.

2. Then I suspected file permissions, and a quick look showed:

   ```bash
   ls -la ~/.lark-channel/profiles/claude/media/
   ```

   Directories were 755 and files 644, all readable, so it wasn't POSIX permissions.

3. My first detour was thinking I'd hit a Claude Code path boundary. The media directory is outside the workspace cwd, `additionalDirectories` in `~/.claude/settings.json` lists only `/tmp` and `~/Desktop`, and there's a known issue with exactly that shape (`anthropics/claude-code#29013`: `additionalDirectories` does not authorise the Read tool, EPERM).

   But the Read tool displayed a jpg from the local media directory just fine. So the next check was the bridge's own session transcripts:

   ```bash
   grep -l "profiles/claude/media" ~/.claude/projects/-Users-kelsonqu--lark-channel-workspaces-claude-default/*.jsonl
   ```

   In all four sessions, every `Read` of an image had returned a normal `tool_result` of `{"type":"image","source":{"type":"base64",...}}`. So this path had worked all along and nothing was wrong on the Claude Code side.

4. The second detour was blaming the file extension. There were a few `.bin` files in the media directory, which suggested the bridge falls back to `.bin` when it can't work out a MIME type, and then the image reader can't identify them.

   ```bash
   cd ~/.lark-channel/profiles/claude/media && for f in *.bin; do file -b "$f"; done
   ```

   All three turned out to be `Zip archive data`, pptx files in fact, and the images had been `.jpg` all along, so that was out too.

5. That brought me back to the original hint, "go look at kimi's docker". Everything so far had looked at the local Claude bridge, but the error was coming from a different one:

   ```bash
   docker ps -a --format '{{.Names}}\t{{.Status}}'
   ```

   It showed `lark-team-bot  Up 26 hours`. That container runs the same bridge with kimi as the agent instead, and `kimi-as-claude.mjs` disguises kimi as the `claude` binary so the bridge calls it as usual. The `Dockerfile` sets `LARK_CHANNEL_HOME=/data/lark-channel` and `WORKDIR=/data/workspace`.

6. Next I read the guard. `kimi-guard.sh` is the PreToolUse hook registered in kimi's `config.toml`, a script every tool call goes through before it runs. Around `kimi-guard.sh:72`:

   ```sh
   case "$P" in
     *lark-channel*)
       block "blocked: /data/lark-channel is the bridge's encrypted keystore, ..." ;;
   ```

   One substring rule covers the entire tree, and the attachment cache at `profiles/<p>/media/` sits right inside it.

7. The decisive evidence was in the guard's log, since its `block()` writes one:

   ```bash
   docker exec lark-team-bot sh -c 'grep media /data/kimi-guard.log | tail -3'
   ```

   ```
   2026-08-11T08:33:05Z  blocked: ... off limits
     tool_name:"Bash"  command:"ls -la /data/lark-channel/profiles/team/media/c5698cbe….jpg"
   2026-08-11T08:33:17Z  blocked: ... off limits
     tool_name:"ReadMediaFile"  path:"/data/lark-channel/profiles/team/media/c5698cbe….jpg"
   2026-08-13T19:15:53Z  blocked: ... off limits
     tool_name:"Bash"  command:"file /data/lark-channel/profiles/team/media/54b2e413….jpg"
   ```

   The timestamp on the last entry matches the image I had just sent. kimi probed the type with Bash `file` first, got blocked and gave up. The two 08-11 entries show more: after `ls` was blocked, it switched to the correct `ReadMediaFile` within 12 seconds, and the guard blocked that too.

## Root cause

The bridge downloads chat attachments into the same tree as the encrypted keystore, and the guard shuts off that whole tree with a single `*lark-channel*` substring rule, so the attachments go down with it.

The timeline fits as well. The comments in `kimi-guard.sh` record that before 2026-08-10 the hook's matcher was only `Bash`, so Read / Write / Edit never went through the guard and images could be viewed. The day the matcher widened to `Bash|Edit|Write|Read`, rules written for Bash command strings started applying to individual file paths. What they covered changed, and nobody reviewed them again.

There's one more detail. `ReadMediaFile` doesn't match the guard's exact `Read|Edit|Write)` case, so it falls all the way through to the catch-all rule that matches the whole event JSON and gets blocked there. The matcher is an unanchored regex (`new RegExp("Bash|Edit|Write|Read").test(name)`), which lets `ReadMediaFile` in, but no branch in the script handles it.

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

Three files, commits `fff71f0` and `bbbfd21`.

From `kimi-guard.sh:68`, I added `ReadMediaFile` to the file-tool branch (its input field is also called `path`, confirmed against the zod schema in the kimi binary) and gave only the read-only tools an explicit exemption:

```sh
case "$TOOL:$P" in
  Read:*/lark-channel/profiles/*/media/*|ReadMediaFile:*/lark-channel/profiles/*/media/*)
    case "$P" in *..*) ;; *) exit 0 ;; esac ;;
esac
```

The exemption opens the media directory level and nothing else, paths containing `..` are still blocked, and so are `Write` / `Edit`. Bash still can't touch the tree at all, because it runs arbitrary shell and you can't contain that by analysing strings, which is also what the guard's comments say. But the block message now tells it to use `ReadMediaFile` instead, since kimi tends to probe with `file` or `ls` first and drops the whole attempt once it sees "off limits", so without the hint it won't switch tools.

`AGENTS.md:285` still said the whole `/data/lark-channel` tree was off limits, so I added the media exception. If the docs lag behind, kimi may read them and not even try.

`entrypoint.sh` also got a check for whether any GC was needed. Attachments don't, but kimi's session directory does.

| Directory | Growth | Cap |
|-|-|-|
| `profiles/*/media/` | 1.2 MB / 6 days | yes, `enforceCacheMaxBytes` 512 MB |
| `.kimi-code/sessions/` | 13 MB / 5 days | none |

The bridge runs `cacheMaxBytes` on every attachment it receives, so size is taken care of. The `cacheTtlMs: 24h` in the config is read once at parse time and never used after that, so there's no time-based cleanup at all. I didn't add it, because the disk isn't under pressure and it would only make "that image from yesterday" unreadable.

Session directories are one per session and never reclaimed, so I put their cleanup at startup:

```sh
find "$S" -mindepth 2 -maxdepth 2 -type d -name 'session_*' -mtime +30 -prune -exec rm -rf {} +
```

30 days matches the expiry of the shim's `.kac-tier` marker, and once that has expired a session can't be resumed anyway, so everything deleted was already beyond recovery. The image has no cron, which is why it runs at startup.

After `docker compose build && up -d`, the check was feeding test events straight to the guard inside the container: `ReadMediaFile` on a real attachment exits 0, `Read` on the keystore config exits 2, and `Bash file` on the same image exits 2 as well.

## Lessons

When an agent says "I don't have permission to read X", that's its paraphrase and not the original error. Next time I'll go straight to the block record in the hook or guard log, which has the `tool_name` and the full `tool_input`, and that's much faster than guessing from the agent's wording. See [[check-hook-logs-when-an-agent-claims-no-permission]].

By writing a deny rule as a path substring I was treating everything under that tree as sensitive. A cache directory sharing a `HOME` with credentials is common, so `ls` the tree before writing the rule.

Widening the set of tools a hook matcher covers also changes what the existing rules mean, because a rule written for shell command strings reaches something entirely different when it's applied to a single file path.

An unanchored matcher regex will also pull in tool names you didn't expect, like `Read` catching `ReadMediaFile`. If the script then dispatches on exact names, you get a gap where a tool comes in and no branch takes it.

## Related
- [[widening-a-hook-matcher-revisits-every-rule]]
- [[verify-hooks-fire-before-trusting-them]]
- [[check-hook-logs-when-an-agent-claims-no-permission]]
- [[TTL]]
- [[GC]]
- [[2026-07-07-unifying-dual-account-claude-config]]
