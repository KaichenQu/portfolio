---
type: agent-lesson
date: 2026-12-20
tags: [cache, backend, testing, review]
aliases: [hardcoded SHA-256 no longer matches, cache never hits and no error, sample file changed hash]
---
# A digest-keyed rule goes stale, silently, when the file's bytes change

**Mistake**: a rule shared one cached inventory across tasks for "the short-blade template" by comparing a file's SHA-256 with the digest the template registry held. An earlier PR had changed the built-in sample's bytes and updated only the table that serves the file, so every new task bound a file with a different digest and the rule answered "private". The comment and the commit message both said the sample was shared. Nothing failed; each new task just made one more cold read.

**Root cause**: the rule identified the file through a digest copied into a second table instead of through the table that serves it. A digest lookup has no failure mode other than a miss, and a miss is indistinguishable from a first read.

**Rule going forward**:
- Key the rule on the registry that serves the file, and accept that registry's recorded earlier versions as well as the current one.
- Test with the identity the entry point hands out (bind the sample to a fresh task and assert on that file), not with a digest copied from the table the rule reads.
- When a comment or commit message says "X is shared" or "X is cached", check it with one membership expression before pushing.
- When changing a built-in file's bytes, search for its old digest across the repository; every hit is a rule that will now miss.

**Source**: [[2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed]]
