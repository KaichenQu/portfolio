---
type: case-debug
date: 2026-07-07
tags: [debug, infra, shell, cron, macos]
aliases: [cron job never ran, scheduled task not firing, set -e pipefail kills silently, security dump-keychain under cron, keepalive stopped working]
status: solved
publish: true
---
# Cron job that looked untriggered, actually a script dying silently

## Symptom
I have a script, `~/bin/cc-ping.sh`, that starts a headless Claude session on a schedule as a keepalive. The trouble was that it "hasn't fired for days". There were no errors anywhere and no session visible in tmux, so the obvious read was that cron wasn't running.

In fact cron was running all along, and the script was dying right after it started. Its keychain pipeline always returns non-zero under cron, `set -e` then kills the whole script, and because stderr never reached disk there was nothing to see.

## Reproduction
It's scheduled by crontab on macOS:

```
0 6,11,16,21 * * * /Users/kelsonqu/bin/cc-ping.sh
```

Since the evening of 2026-06-20 the same thing has happened at every scheduled time. The script starts, exits immediately, and leaves no trace of an error.

## Investigation timeline

1. I suspected cron itself first and looked at these two:

   ```bash
   crontab -l
   tail -60 ~/.cache/cc-ping.log
   ```

   The crontab entry was still there, and the log had `===== start session=... =====` at 6, 11, 16 and 21 every day. So cron had been firing the whole time, and "it never triggered" was my illusion. What was actually wrong came after the start line. Before 6-20 every round logged a complete start → ready → done, but after `21:00` on 6-20 each round has only the start line and everything after it is missing.

2. Next I narrowed down where it dies. The first code after the start line that's sure to write to the log is inside `sync_creds`, where all three branches (success, failure and not-found) call `log`, and after that `dump_screen "after-launch"` appends unconditionally. Neither showed up, so the script was dying inside `sync_creds`. I saw no error because the old script never sent stderr to disk and cron threw the mail away.

3. Then I read `sync_creds`. The script opens with `set -euo pipefail`, and the function has this in it:

   ```bash
   result="$(security dump-keychain 2>/dev/null \
     | grep -oE '"Claude Code-credentials[^"]*"' \
     | ... | sort -t$'\t' -k1,1nr | head -n1)"
   ```

   Under cron there's no GUI security session, so `security dump-keychain` can't reach the keychain and fails. And even when it can, `grep` returns 1 if nothing matches. With `pipefail` on, one failing link makes the whole pipeline non-zero, so the command-substitution assignment fails too and `set -e` kills the script. All of this happens before `tmux new-session`, which is why nothing ever launched.

4. To verify the change (described under Fix), there was a syntax check first and then a full run in the same minimal environment cron uses:

   ```bash
   bash -n ~/bin/cc-ping.sh
   env -i HOME="$HOME" PATH="<PATH from crontab>" SHELL=/bin/bash ~/bin/cc-ping.sh
   ```

   The log showed the complete chain, and the exit code was 0:

   ```
   [2026-07-07T13:33:12] ===== start session=cc-ping-1783456392 =====
   [2026-07-07T13:33:12] synced freshest keychain credential (exp=...) -> ~/.claude/.credentials.json
   [2026-07-07T13:33:27] claude is ready, sending message
   [2026-07-07T13:33:45] ===== done =====
   ```

5. The path where the keychain is completely unavailable needed its own test, because the keychain happened to be reachable during step 4. `env -i` clears environment variables but leaves the GUI security session in place, so that run only exercised the success branch. A minimal reproduction with `false` in place of `security` confirmed that under `set -euo pipefail` the script now takes the WARN branch, keeps going and exits normally.

```mermaid
flowchart TB
  A["cron fires the script"] --> B["log start (the only line written)"]
  B --> C["sync_creds: security dump-keychain | grep ..."]
  C --> D["no keychain access under cron<br/>pipeline returns non-zero (pipefail)"]
  D --> E["command substitution fails<br/>set -e kills the script"]
  E --> F["stderr goes to cron mail, discarded<br/>silent death"]
  classDef bad fill:#c0392b,color:#fff
  class D,E bad
```

## Root cause
Under `set -euo pipefail`, the keychain pipeline in `sync_creds` is guaranteed to return non-zero under cron, either because `security` fails with no GUI session or because `grep` matches nothing. The command-substitution assignment then fails, `set -e` fires, and the script is killed before it ever starts tmux. stderr was never written to disk, so from outside it looked like cron wasn't triggering.

## Fix
There are three changes in `~/bin/cc-ping.sh`:

- `cc-ping.sh:11` gets `exec 2>>"$LOG"`, so all stderr goes into the log and the next failure won't be silent.
- `cc-ping.sh:51` gets `|| true` on the end of the keychain pipeline, so missing credentials take the WARN branch instead of crashing the script.
- `cc-ping.sh:74`, the call site, becomes `sync_creds || log "WARN: ..."`. Calling a function with `||` turns off `set -e` inside its body, so no error in there can kill the script again, and Claude falls back to the existing credentials file.

I didn't just drop `set -euo pipefail`, because the rest of the script, tmux and send-keys, should still fail fast. Only the best-effort credential sync needs to tolerate errors, so the exemption stays in that one place.

## Lessons
When a scheduled job "didn't fire", I'd first work out whether the schedule never happened or the script died silently, and a start marker in the log settles that at a glance. On where to put that log line, see [[log-placement]].

What got me here was `set -e`, command substitution and `pipefail` together. In `var="$(a | b)"` any non-zero link kills the script, including the completely normal case of `grep` returning 1 because nothing matched. See [[command-substitution-failure-kills-script-under-set-e]].

In a cron script I'd put `exec 2>>"$LOG"` ahead of the first line of real work from now on, or every error ends up in cron mail and gets thrown away.

I can simulate cron with `env -i HOME=... PATH=<PATH from crontab>`, but keychain access on macOS follows the security session and not environment variables. So `env -i` can't simulate "keychain unreachable", and that path needs its own minimal reproduction.

## Related
- [[pipefail]]
- [[log-placement]]
- [[systematic-troubleshooting]]
- [[command-substitution-failure-kills-script-under-set-e]]
