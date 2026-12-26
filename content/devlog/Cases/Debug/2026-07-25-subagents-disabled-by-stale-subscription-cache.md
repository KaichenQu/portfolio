---
type: case-debug
date: 2026-07-25
tags: [debug, infra, claude-code]
aliases: [Claude never delegates, do not spawn agents prompt, wrong plan after upgrade, log in again fixes it]
status: solved
publish: true
---
# subagents never spawn on their own, every local config is correct, and the root cause is a stale cached subscription tier

Claude Code can hand part of a job to a subagent, a second agent that works on its own. I wanted to know whether my model does that by default, and what I saw was that it never did on its own. Nothing in my local config explained it, yet every session carried this passage, which I hadn't written:

```
**Do not spawn agents unless the user asks.** Each spawn starts cold and
re-derives context you already have — it's the expensive path on this plan.
```

The cause was an out-of-date record of my subscription. I'm on the Max plan, but the account record Claude Code had cached still said `pro` from before the upgrade, and the program adds that passage only for Pro accounts. Logging in again fixed it, with no change to any code or config.

## Symptom

The passage was there from the start of every session, and nothing had to be done to trigger it. The only lead in it was the phrase "this plan", which means the text depends on the subscription tier.

## Investigation

The agent suspected the local config first. The settings had no subagent option, no permission rule and no hook that could account for it, and a search of the whole config folder for the injected wording found nothing, so it could only come from the program itself.

Claude Code is a compiled binary, but its JavaScript source is still inside as strings. Searching the binary directly took two detours. The first regex asked for 280 characters of context and grep refused, because its repetition limit is 255. The second asked for 250 and ran the full 120 seconds before it was moved to the background. Dumping the strings to a text file first made every later query come back in seconds:

```bash
strings -n 6 2.1.220 > "$TMPDIR/cc.strings"   # 394254 lines
grep -n -B4 "Do not spawn agents unless" "$TMPDIR/cc.strings"
```

That turned up the code that puts the passage together:

```js
m=Aa()==="pro"?`
**Do not spawn agents unless the user asks.** ...`:""
```

The passage goes into the description of the tool that starts agents, on the condition that the subscription tier is `pro`. The function that supplies the tier only reads it from the cached account record.

The agent then tried to read the tier itself, but a hook protects the credentials file, and it's right to. So the agent had to infer it. The passage occurs once in the whole binary and no branch for Max or Team uses it, so if it shows up in a session, the program believes the account is Pro at that moment.

But my account is Max, at $200 a month, so only one of the two could be right. Either the active account wasn't that Max account, since I run several, or the cached tier had never been refreshed after the upgrade. Both meant logging in again.

After I logged back in the agent checked once more. The binary was unchanged, but the passage was gone from the session and another branch had taken its place, so it had gone from "don't spawn" to "spawn when it fits":

```
Reach for this when the task matches an available agent type, **when you have independent work to run in parallel** ...
```

## Cause

Two independent conditions stack, and the broken one is the tier that comes from the cached account record:

```mermaid
flowchart TB
    A[Assemble Agent tool description] --> B{"subscriptionType<br/>read by Aa()"}
    B -->|pro| C["Inject suppressing text<br/>Do not spawn agents<br/>unless the user asks"]
    B -->|max / team| D["Inject encouraging text<br/>Reach for this when<br/>you have independent work"]
    C --> E{"Model carries<br/>opus_5_prompt_bundle"}
    D --> E
    E -->|yes| F["Append two lines<br/>Do not call the AgentTool<br/>unless the user requested it"]
    E -->|no| G[Nothing appended]
    H["Cached account record<br/>not refreshed after Max upgrade<br/>still says pro"] -.feeds.-> B
    classDef root fill:#ffdddd,stroke:#cc0000
    class H root
```

Every local config file was correct. The program went by the old tier and added the text meant for Pro, and from outside that looks like a model that never delegates, with nothing in any config to explain it.

The second condition has nothing to do with the subscription. On any plan, a model that carries the Opus 5 prompt bundle gets two extra lines telling it not to start agents or workflows unless asked. The same bundle has sections that match the official Opus 5 prompting guide almost word for word, so this is official tuning and not a downgrade aimed at me. Those two lines were still there after the login, as expected.

## Fix

Log in again. No code or config has to change.

## Lessons

When a prompt says "this plan", "your plan" or "on this tier", look at the cached identity first. Wording like that means the text is assembled on the fly from account state, so next time I'll go straight there and not dig through more config.

Check what the running program believes before reading its code. My config was correct and the runtime state still wasn't, which is a better-hidden version of [[config-on-disk-is-not-config-in-effect]]. In that note a file was written and never loaded, while here the file and the load were both fine and the identity cached at runtime was wrong. The status command shows which account and plan the program thinks it has, so it comes first.

A value that can't be read can still be inferred. Once it's established that only one branch in the whole program produces a piece of text, seeing the text proves that branch's condition held. That's how the tier was worked out here without opening the credentials.

## References

- Claude Code version examined: 2.1.220
- The cached value: `subscriptionType` in the OAuth account record
- Account and plan as the program sees them: `/status`
- The second condition: `opus_5_prompt_bundle`, telemetry codename `heron_brook`
- grep's refusal: `grep: maximum repetition exceeds 255`

## Related

- [[config-on-disk-is-not-config-in-effect]]
- [[dump-then-grep-strings-from-binaries]]
- [[2026-07-25-trimming-claude-md-and-splitting-agents-index]]
- [[2026-07-07-unifying-dual-account-claude-config]]
- [[MCP]]
