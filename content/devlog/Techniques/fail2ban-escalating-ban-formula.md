---
type: trick
date: 2026-09-05
tags: [infra, security, ssh, fail2ban]
aliases: [ssh brute force ban longer, repeat offender ip blocking, exponential ban duration, fail2ban bantime increment]
---
# fail2ban escalating ban time with a custom formula

fail2ban is a tool that bans an IP address for a while. It can also make the ban longer each time the same address comes back, with a formula you write yourself.

The formula here keeps the first two bans at one hour and grows exponentially from the third, to 8 hours, then 16, then 32, up to a ceiling of 30 days. If the longer bans are to survive quiet periods, one other setting has to change too, because fail2ban forgets an address after a day by default, and a forgotten address starts again from the first ban.

![The first two bans last one hour, the next climb to 8, 16 and 32 hours, and the formula eventually hits the 30-day cap.](../Diagrams/fail2ban-escalating-ban-formula.ban-duration.svg)

## Formula

```ini
[DEFAULT]
bantime  = 1h
bantime.increment = true
bantime.maxtime = 30d
bantime.formula = ban.Time * (1 if ban.Count < 2 else 2 ** min(ban.Count + 1, 20))
```

The formula is a Python expression. In it, `ban.Time` is the base length and `ban.Count` is how many times the address has been banned before:

| Ban number | `ban.Count` | Length |
|---|---|---|
| 1 | 0 | 1 h |
| 2 | 1 | 1 h |
| 3 | 2 | 8 h |
| 4 | 3 | 16 h |
| 5 | 4 | 32 h |
| n | n-1 | 2^n h, capped at 30 d from the 10th ban |

Two ceilings keep the result bounded however often an address comes back, one on the exponent and one on the final length. I don't reset the count or make it wrap around. It's only a small integer per address in fail2ban's database, and resetting it hands a repeat offender a fresh short ban.

## Ban history

How long fail2ban remembers an address is set by `dbpurgeage`, one day by default. That's the setting to raise.

The trap is where to put it. It belongs to the daemon, the background process, and not to the rules for one service. Put under `[DEFAULT]` in `jail.local`, beside the ban settings above, it's silently ignored. It goes in `/etc/fail2ban/fail2ban.local`:

```ini
[Definition]
dbpurgeage = 60d
```

The history survives a restart of fail2ban, and the startup log shows the bans being restored.

## Check

This prints the settings the daemon will load. It only reads the files, so it needs neither sudo nor a running daemon:

```bash
fail2ban-client -d | grep -E "formula|maxtime|increment|purgeage"
```

If the history setting is in the wrong file, it still shows one day here.

Asking the running daemon for the formula is no use as a check. On v1.0.2 it answers `None` even when the formula is active. And after a restart, give the daemon a moment before asking it anything.

## References

- The query that answers `None`: `sudo fail2ban-client get sshd bantime.formula`
- Restart, wait, then ask: `sudo systemctl restart fail2ban && sleep 3 && sudo fail2ban-client status sshd`
- The startup log line for a restored ban: `Restore Ban`
- What the check prints for the setting in the wrong file: `dbpurgeage 1d`

## Related

- [[process-network]]
- [[SSH]]
