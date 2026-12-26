---
type: case-debug
date: 2026-07-25
tags: [debug, infra, claude-code]
aliases: [Claude never delegates, do not spawn agents prompt, wrong plan after upgrade, log in again fixes it]
status: solved
publish: true
---
# subagents never spawn on their own, every local config is correct, and the root cause is a stale cached subscription tier

## Symptom

I wanted to know "does my model spawn subagents by default?" and what I saw was that it never dispatched one on its own. Nothing under `~/.claude/` explained it, yet this passage, which I hadn't written, was sitting in the session's context:

```
**Do not spawn agents unless the user asks.** Each spawn starts cold and
re-derives context you already have — it's the expensive path on this plan.
```

The only lead in it was `this plan`, so the passage depends on the subscription tier. It turned out that Claude Code's cached account record still had the pre-upgrade `pro`, and logging in again fixed it.

## Reproduction

Every session. You don't have to do anything, it's there from startup.

## Investigation timeline

1. The agent suspected the local config first and checked the settings:

   ```bash
   grep -nE 'model|SUBAGENT|effort' ~/.claude/settings.json
   ```

   It printed `50: "model": "opus"` and `220: "effortLevel": "xhigh"`, with no `CLAUDE_CODE_SUBAGENT_MODEL`, no `Agent(...)` permission rule and no hook. It also noticed something that didn't match: memory had the main model down as fable when it's actually opus, but that's a separate matter.

2. Then it searched for the text globally to make sure it wasn't coming from my files:

   ```bash
   grep -rn "Do not call the AgentTool" ~/.claude/
   ```

   Zero results, so it could only come from the CLI itself.

3. Next it located the binary:

   ```bash
   which -a claude          # → /Users/kelsonqu/.local/bin/claude
   ls -la ~/.local/bin/claude  # → symlink to versions/2.1.220
   file 2.1.220             # → Mach-O 64-bit executable arm64
   ```

   It's a compiled native binary with no separate `cli.js`, but the JS source is still in there as strings:

   ```bash
   strings -n 20 2.1.220 | grep -i "Do not call the AgentTool"
   ```

   That hit, so the source was settled.

4. Its first detour was grabbing the context straight out of the binary, to see what condition guards that string:

   ```bash
   grep -a -o -E ".{280}\*\*Do not spawn agents unless the user asks" 2.1.220
   ```

   The answer was `grep: maximum repetition exceeds 255`, because the `{n}` limit in BRE/ERE is 255.

5. The second detour was dropping to 250, which didn't help either. `.{250}` stopped erroring, but the command ran the full 120 seconds and got moved to the background, since a backtracking regex over tens of megabytes of binary is unusably slow.

6. So it changed approach and dumped the strings first, then grepped, and after that every query came back in seconds:

   ```bash
   strings -n 6 2.1.220 > "$TMPDIR/cc.strings"   # 394254 lines
   grep -n -B4 "Do not spawn agents unless" "$TMPDIR/cc.strings"
   ```

   That gave up the assembly logic:

   ```js
   f=Cq()==="default",
   m=Aa()==="pro"?`
   **Do not spawn agents unless the user asks.** ...`:""
   ```

   `m` is the slot spliced into the Agent tool description, and the condition is that the subscription tier equals `pro`.

7. The agent went on into `Aa()`:

   ```js
   function Aa(){if(f3i())return p3i();if(!zb())return null;
                 let e=ms();if(!e)return null;return e.subscriptionType??null}
   function f3i(){return fXt&&Ibc!==null&&!1}
   ```

   The trailing `&&!1` in `f3i()` makes it always false, a dead branch, so all `Aa()` really does is read `subscriptionType` from the cached account record.

8. A second gate turned up here that has nothing to do with the subscription. The two lines at the end of the file, "Do not call the AgentTool" and "Do not use workflows", come from a separate mechanism:

   ```js
   ttp=["Do not call the AgentTool unless the user requested it",
        "Do not use workflows or deep-research unless the user requested it"]
   function tXn(e){if(e===void 0)return!1;
                   if(LN(lo(e),"opus_5_prompt_bundle")!==!0)return!1;
                   return!Ke(nug,!1)}
   nug="tengu_fennel_godwit"
   ```

   It only checks whether the model carries `opus_5_prompt_bundle`, and it injects on any plan, under the telemetry codename `heron_brook`. The same bundle also has the `# Delivering work` and `# Corrections` sections, which match the recommended wording in the official Opus 5 prompting guide almost word for word, so this is official tuning and not a downgrade aimed at me.

9. The agent tried to read the account plan directly and got blocked:

   ```bash
   grep -o '"subscriptionType":"[^"]*"' ~/.claude/.claude.json   # empty
   grep -o '"subscriptionType":"[^"]*"' ~/.claude/.credentials.json
   # → Access denied: '.credentials.json' is protected by default patterns
   ```

   A hook blocks the credentials file, and it's right to. That route was closed, so it could only infer.

10. For the inference to hold, the `pro` branch had to be the only one using this text, so other tiers injecting the same thing had to be ruled out:

    ```bash
    grep -c "Do not spawn agents unless the user asks" "$TMPDIR/cc.strings"   # → 1
    grep -o -E 'Aa\(\)==="(max|team|enterprise)"\?' "$TMPDIR/cc.strings"      # → empty
    ```

    It occurs 1 time in the whole binary and no max/team branch uses it. So if the passage is in the context, `Aa()` is returning `"pro"` right now.

11. But my account is Max, at $200 a month, so the agent could only have one of the two right. That left two possibilities. Either the active account wasn't that Max account (I run claude1/2/3 as separate accounts, with account2 symlinked into `~/.claude`), or the cached `subscriptionType` had never been refreshed after the upgrade. Both meant logging in again.

12. After I logged back in the agent checked again. The binary was unchanged (`grep -c` still 1, the text still at line 351940), but the `m` slot in the context was empty and a different branch had taken its place (line 351949):

    > Reach for this when the task matches an available agent type, **when you have independent work to run in parallel** ...

    It had gone from "don't spawn" to "spawn when it fits". The second gate's two lines were still there, as expected.

## Root cause

Two independent gates stack, and the left-hand hop is the broken one:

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

Every local config file was correct, but the `subscriptionType` in Claude Code's cached OAuth account record was still the pre-upgrade `pro`. The binary went by that stale value and injected the Pro-only suppression text, which from outside looks like "subagents never spawn on their own" with nothing in any config to account for it.

## Fix

The fix is to log in again, with no code or config changes.

I left `"model": "opus"` at `~/.claude/settings.json:50` as it is. The official docs describe Opus 5 as a step-change on long-horizon agentic work at half the cost of Fable 5, so the premise behind "Fable as orchestrator" no longer holds.

## Lessons

When I see wording like `this plan`, `your plan` or `on this tier` again, I'll go straight to the identity cache instead of digging through more config, because wording like that means the passage is assembled on the fly from account state.

My config was correct here and the runtime state still wasn't, so checking the files isn't enough. This is a better-hidden version of [[config-on-disk-is-not-config-in-effect]]. That note is about a file that was written but never loaded, while here the file and the load were both fine and what was wrong was the identity cached at runtime. So the order should be `/status` first, to see which account and plan the runtime believes it has, and only then the code.

I noted the technique for digging strings out of binaries separately in [[dump-then-grep-strings-from-binaries]].

You can still infer things when you can't read the credential. Establish that the branch producing a piece of text is globally unique with no sibling that produces it, and from then on seeing the text proves the condition held, without ever reading the value.

## Related
- [[config-on-disk-is-not-config-in-effect]]
- [[dump-then-grep-strings-from-binaries]]
- [[2026-07-25-trimming-claude-md-and-splitting-agents-index]]
- [[2026-07-07-unifying-dual-account-claude-config]]
- [[MCP]]
