---
type: trick
date: 2026-07-25
tags: [shell, debug, reverse-engineering]
aliases: [grep binary file too slow, search inside compiled executable, strings then grep, maximum repetition exceeds 255]
---
# Dump strings from a binary before grepping them

Finding the context around a piece of text inside a native binary of tens of megabytes is painful if I search the binary directly, because a backtracking regex against raw binary data takes minutes at best. So I first run the `strings` command once, which writes the printable text in the binary out to a text file, and search that file. Every query after that is sub-second, I can print the lines around a match, and I can keep adjusting the pattern.

![Writing the printable text out once lets every later search read a text file and leave the binary alone.](../Diagrams/dump-then-grep-strings-from-binaries.reusable-dump.svg)

```bash
strings -n 6 ./some-binary > "$TMPDIR/bin.strings"   # once, a few seconds
grep -n -B4 "string you're looking for" "$TMPDIR/bin.strings"   # every query after that
grep -o -E 'function myFunc.{0,250}' "$TMPDIR/bin.strings"
```

It's especially useful for bundled JavaScript, such as binaries compiled by Bun or Deno. The source stays in the binary as complete strings, so I can read function bodies and ternary expressions straight out of it.

There's a limit to know about when asking grep for the characters before a match. In grep's basic and extended regexes a repetition count can't go above 255, so a pattern that wants the 280 characters in front fails outright with `maximum repetition exceeds 255`. That's another sign to switch to the text file and print the lines before the match, as the second command above does.

## Related

- [[2026-07-25-subagents-disabled-by-stale-subscription-cache]]
- [[search]]
