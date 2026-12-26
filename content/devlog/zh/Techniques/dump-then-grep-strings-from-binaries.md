---
type: trick
date: 2026-07-25
tags: [shell, debug, reverse-engineering]
aliases: [grep 二进制太慢, 二进制里搜字符串, 逆向查打包后的 JS, strings 导出再查]
---
# 二进制字符串的导出与搜索

要查几十 MB 的原生二进制里某段文字的上下文，直接搜二进制会很慢，因为带回溯的正则在原始二进制上跑，动不动就要几分钟。我会先跑一次 `strings` 命令，把二进制里能打印的文字导成文本文件，后面都搜这份文本。这样每次查都不到一秒，还能看匹配处前后的行，随时调匹配模式。

![先把能打印的文字导出一次，以后每次搜索都只读文本文件，不用再碰二进制。](../Diagrams/dump-then-grep-strings-from-binaries.reusable-dump.svg)

```bash
strings -n 6 ./some-binary > "$TMPDIR/bin.strings"   # once, a few seconds
grep -n -B4 "string you're looking for" "$TMPDIR/bin.strings"   # every query after that
grep -o -E 'function myFunc.{0,250}' "$TMPDIR/bin.strings"
```

这个办法查打包过的 JavaScript 尤其好用，比如 Bun 或 Deno 编译出来的二进制，因为源码在里面还是完整的字符串，函数体和三元表达式直接就能读。

要是想让 grep 把匹配处前面的字符也一起取出来，会碰到上限。grep 的基本正则和扩展正则（BRE/ERE）里，重复次数最多 255，想取前面 280 个字符就会直接报 `maximum repetition exceeds 255`。看到这个报错，也该改成先导出文本，再像上面第二条命令那样看匹配处前面的几行。

## 相关

- [[zh/Cases/Debug/2026-07-25-subagents-disabled-by-stale-subscription-cache|2026-07-25-subagents-disabled-by-stale-subscription-cache]]
- [[zh/Cheatsheets/search|search]]
