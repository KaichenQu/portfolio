---
type: case-debug
date: 2026-07-07
tags: [debug, infra, shell, cron, macos]
aliases: [cron job never ran, scheduled task not firing, set -e pipefail kills silently, security dump-keychain under cron, keepalive stopped working]
status: solved
publish: true
---
# Cron job that looked untriggered, actually a script dying silently

I have a script that starts a headless Claude session on a schedule, as a keepalive, and it looked as if it hadn't run for days. There were no errors anywhere and no session showing in tmux, so the obvious read was that cron, the scheduler, wasn't running.

In fact cron had been firing on time all along, and the script was dying right after it started. One of its first steps reads a credential from the macOS keychain. That read fails under cron, and the script is set to quit as soon as any command fails. Error output never reached the disk, so there was nothing to see. The fix lets that one step fail without ending the script, and sends every error to the log.

## Symptom

The job is scheduled four times a day:

```
0 6,11,16,21 * * * /Users/kelsonqu/bin/cc-ping.sh
```

Since the evening of 2026-06-20 the same thing has happened at every one of those times. The script starts, exits immediately, and leaves no trace of an error.

## Cause

I suspected cron itself first, so I looked at the schedule and at the script's log. The entry was still there, and the log had a start line at 6, 11, 16 and 21 every day, so "it never triggered" was my illusion. What was wrong came after that line. Before 6-20 every round logged a start, a ready and a done, but after 21:00 on 6-20 each round has only the start.

That showed where to look. The first step after the start line copies the credential out of the keychain, and it writes to the log whether it succeeds, fails or finds nothing. None of those lines was there, so the script was dying inside that step. I saw no error because the old script never sent its error output to disk and cron threw the mail away.

The script opens with `set -euo pipefail`, and the step has this in it:

```bash
result="$(security dump-keychain 2>/dev/null \
  | grep -oE '"Claude Code-credentials[^"]*"' \
  | ... | sort -t$'\t' -k1,1nr | head -n1)"
```

Under cron there's no GUI security session, so the first command can't reach the keychain and fails. Even when it can, grep returns 1 if nothing matches. With `pipefail` on, one failing command makes the whole pipeline fail, so the assignment fails too and `set -e` kills the script. All of this happens before tmux is started, which is why no session ever launched.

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

## Fix

Three lines changed:

```bash
# line 11, near the top
exec 2>>"$LOG"
# line 51, on the end of the keychain pipeline
|| true
# line 74, where the credential step is called
sync_creds || log "WARN: ..."
```

The first sends all error output to the log, so the next failure won't be silent. The second lets a missing credential take the warning branch instead of crashing the script. The third works because calling a function this way turns off `set -e` inside its body, so no error in there can kill the script again, and Claude falls back to the credentials file it already has.

I didn't just drop the strict mode, because the rest of the script, which drives tmux, should still fail fast. Only the credential step is best effort, so the exemption stays in that one place.

The changed script was then run in the same bare environment cron uses:

```bash
env -i HOME="$HOME" PATH="<PATH from crontab>" SHELL=/bin/bash ~/bin/cc-ping.sh
```

The log showed the complete chain and the exit code was 0. But the keychain happened to be reachable during that run, so it only tested the success path. A minimal reproduction with an always-failing command in place of the keychain one covered the other one, and the script now logs the warning, keeps going and exits normally.

## Lessons

When a scheduled job "didn't fire", first work out whether the schedule never happened or the script died silently. A start line in the log settles that at a glance. Where to put such a line is in [[log-placement]].

In a script that quits on errors, a pipeline inside a command substitution can kill the whole script. With `pipefail` on, any command in it that returns non-zero is enough, including the completely normal case of grep finding no match, and that combination is what got me here. See [[command-substitution-failure-kills-script-under-set-e]].

A cron script should send its errors to the log before the first line of real work. I'll do that from now on, or every error ends up in cron mail and gets thrown away.

A cleared environment simulates cron, but it can't simulate a keychain that is out of reach. Keychain access on macOS follows the security session and not environment variables, so that path needs its own minimal reproduction.

## References

- The script: `~/bin/cc-ping.sh`; the credential step is its function `sync_creds`
- Its log: `~/.cache/cc-ping.log`

## Related

- [[pipefail]]
- [[log-placement]]
- [[systematic-troubleshooting]]
- [[command-substitution-failure-kills-script-under-set-e]]
