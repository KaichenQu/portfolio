---
type: trick
date: 2026-07-25
tags: [shell, debug, reverse-engineering]
aliases: [grep binary file too slow, search inside compiled executable, strings then grep, maximum repetition exceeds 255]
---
# Dump strings from a binary before grepping them

To find the context around a string inside a native binary that's tens of megabytes, I don't `grep -a` it directly, because a backtracking regex against raw binary data slows to minutes at best. I run `strings` once to dump it to a text file, and after that every query is sub-second, I can use `-A`/`-B` for context, and I can keep adjusting the pattern.

![Dumping printable strings once lets repeated grep queries operate on text instead of rescanning the binary.](../Diagrams/dump-then-grep-strings-from-binaries.reusable-dump.svg)

BRE/ERE also caps `{n}` at 255, so `grep -oE ".{280}<pattern>"` fails outright with `maximum repetition exceeds 255`, and that's another sign to switch to the dump with `-B`.

```bash
strings -n 6 ./some-binary > "$TMPDIR/bin.strings"   # once, a few seconds
grep -n -B4 "string you're looking for" "$TMPDIR/bin.strings"   # every query after that
grep -o -E 'function myFunc.{0,250}' "$TMPDIR/bin.strings"
```

It's especially useful for bundled JS, such as bun/deno compiled binaries, since the source stays in the binary as complete strings and I can read function bodies and ternary expressions straight out of it.

## Related
- [[2026-07-25-subagents-disabled-by-stale-subscription-cache]]
- [[search]]
