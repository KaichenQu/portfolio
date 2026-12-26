---
type: case-design
date: 2026-11-09
tags: [design, frontend, nextjs, seo, privacy, redaction, git, vercel]
aliases: [public blog from Obsidian vault, masking company secrets before publish, where to censor sensitive words, devlog sync to portfolio site, canonical url pointed at dead host]
status: solved
publish: true
---
# Publishing a private notebook with redaction at sync time

I wanted a blog at `/blog` on my portfolio site (Next.js 15, a public GitHub repo, deployed by Vercel from `main`) that publishes this vault. The awkward part is that the vault is private and many of its notes describe systems at work. So I had redaction run in one place only, the script that copies notes from the vault into the repo, and every check in that script runs before the first write and stops the sync if it fails, so the browser only ever gets redacted text.

The first public sync shipped 113 notes and 18 diagrams, and I held back ten notes because in those the story itself is the sensitive part. Then the live check after deploy still found a bug that three PRs, two reviews and 185 tests had passed over. `SITE_URL` pointed at `www.kelsonqu.com`, a host with no [[DNS]] record, and pointing it at the apex fixed it.

![Sync redacts notebook content in memory and checks all ten views before anything is written to the mirror or published.](../../Diagrams/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync.pipeline.svg)

## Background and constraints

- The repo is public, so anything committed there stays readable in history even after a later commit removes it.
- There were 123 notes at the start. 14 of them carried a `project:` marker for work systems, and their bodies named environments, environment variables and internal PR numbers.
- I decided four things, in this order.
  1. Deploys should be automatic.
  2. Text should be redacted on publish, with the masked parts drawn as a mosaic.
  3. Later notes should publish with one command.
  4. Notes whose story is the sensitive part should be held back.
- The site is on Tailwind 3, and the brief ruled out a Tailwind 4 migration and any Quartz, Fumadocs or Contentlayer dependency.

## Candidate options

### Blog layout

| Candidate | Stars on 2026-11-09 | Outcome |
| --- | --- | --- |
| Quartz 4 (`jackyzha0/quartz`, MIT) | 13,558 | picked as the layout model, implemented natively |
| fumadocs | 13,581 | needs Tailwind 4; the site is on Tailwind 3 |
| timlrx `tailwind-nextjs-starter-blog` | 10,555 | looked at, not picked |
| astro-paper | 5,197 | Astro, not Next.js |

Quartz is built for Obsidian content, with double-bracket wikilinks, `==highlights==`, Mermaid and folders. But it's its own static-site generator, so it can't mount inside a Next.js app. I copied its layout instead, with the explorer on the left, the article in the centre, the table of contents and backlinks on the right, and tag pages.

### Where redaction runs

Redaction could have happened in the browser, as a CSS blur over the real text, but then the text would still sit in the public repo and in the built HTML, so I rejected that. I put it in the copy script at sync time, which means the repo and the build only ever hold masked text.

### Where the patterns live

The pattern list is itself a list of the sensitive terms, so it couldn't go in the public repo. I keep it in the private vault at `_meta/redactions.txt`, and `DEVLOG_REDACTIONS` can override that. If the file is missing or empty, the sync aborts.

## Decision

The sync in `scripts/sync-devlog.mjs` is the only way private text gets into the public repo. It reads every note and diagram, redacts them in memory and runs a backstop over the output, and if any check fails it writes nothing. The mirror also has just one route into the git index, which is `npm run devlog:publish`.

A match turns into a run of U+2592 (the medium-shade block). The run is as long as the match rounded up to a multiple of 4 and capped at 24, so the exact length of the hidden term doesn't leak (`scripts/sync-devlog.mjs:104-106`). The page wraps each run in a `span.redacted` and draws it as a mosaic (`src/components/blog/mosaic.tsx:7-18`).

## Second copies of the text

Besides the body, each file can carry the same text in places like its frontmatter or inside an SVG, and each of those needs its own handling.

| Copy | Handling | Where |
| --- | --- | --- |
| frontmatter `project`, `links`, `source`, `triggers` | dropped from the mirror | `scripts/sync-devlog.mjs:35` |
| draw.io editable source in the root `content` attribute | stripped | `scripts/sync-devlog.mjs:318-331` |
| PNG label fallback inside each `<switch>` | stripped; text replacement cannot reach a bitmap | `scripts/sync-devlog.mjs:324-330` |
| any `data:` payload left in an SVG | the sync aborts | `scripts/sync-devlog.mjs:434-437` |
| a held-back note's stem in the output | the sync aborts | `scripts/sync-devlog.mjs:287-291` |

## Two kinds of sensitivity

In some notes the only private things are names, hosts or identifiers, and a pattern can mask those; I call that term-level sensitivity.

In others it's what happened that can't go out, like who the customer was or how the infrastructure is laid out, which is narrative sensitivity. Even with every noun masked a reader could still follow it, and a pattern can't help with that, so I mark those notes `publish: false`.

Ten notes ended up held back. An earlier message to me said nine, because it had missed a technique note, and a later message corrected the count. Holding them back also shrank the redaction work a lot. The first full sync masked 397 matches in 18 notes and 8 diagrams, and after the hold-back it was 101 matches in 9 notes and 3 diagrams.

## Links to held-back notes

Published notes still linked to held-back ones, 26 wikilinks across 16 notes. An unresolved link renders its target's stem, and the topic maps put a one-line summary next to each link, so a link alone could give away what a held-back note says. The sync deals with these links before it masks any patterns (`scripts/sync-devlog.mjs:187-232`).

1. If all the links on a list line point at held-back notes, the line is dropped.
2. Any other link to a held-back note becomes a fixed run of 8 mask characters.
3. A section that had list items and lost all of them in step 1 is removed, along with its heading and intro sentence. A section that never had list items stays.
4. If a held-back stem or slug is still anywhere in the output, the backstop aborts.

Step 3 came from looking at the mirror, where step 1 had left five map sections as a bare heading.

## Independent privacy review

An independent review of the redaction PR found no leak with the real vault, but it did find several paths that failed open.

| Finding | Fix | Test |
| --- | --- | --- |
| Masking ran pattern by pattern on the previous pattern's output. An earlier mask could remove the context a later lookbehind or an overlapping literal needed, and the backstop reran the same patterns on already-masked text, so it could not see the miss. | Collect the match ranges of every pattern on the original text, merge overlapping ranges, mask once (`scripts/sync-devlog.mjs:146-176`). | `scripts/sync-devlog.test.mjs:188`, `:198` |
| The backstop looked only at the raw output. | Test every pattern against several views of every output file and abort on any hit (`scripts/sync-devlog.mjs:244-293`). | `scripts/sync-devlog.test.mjs:499` |
| Pattern parsing accepted malformed lines. | A line starting with `/` must be exactly `/body/flags`; trailing whitespace throws; errors name the line number only (`scripts/sync-devlog.mjs:65-102`). | `scripts/sync-devlog.test.mjs:233` |
| `publish:` accepted any value. | Only `true` or `false`, any case, optionally quoted (`scripts/sync-devlog.mjs:48-58`). | `scripts/sync-devlog.test.mjs:277`, `:289` |
| A frontmatter block that did not parse was treated as body, so `publish: false` was ignored. | It throws (`scripts/sync-devlog.mjs:38-46`). | `scripts/sync-devlog.test.mjs:108` |

The backstop doesn't only look at the raw output. It also undoes the ways a term can be split or encoded and checks each of those views.

| View | What it undoes |
| --- | --- |
| raw | nothing |
| tags joined, tags spaced | a term split by `<span>` or `<br/>` |
| entities | `&#160;` or a numeric entity inside a word |
| unicode spaces | non-breaking and other Unicode spaces |
| whitespace collapsed | a soft wrap |
| percent decoded | `%20` |
| emphasis removed | `**`, `_`, `~~`, `==` |
| all, tags joined / all, tags spaced | the steps chained, for a split that needs two of them |

The review round took the redaction PR from 148 to 181 tests (sync tests 24 to 52, publish tests 4 to 9). The fix for the emptied sections added 4 more, so 185.

## Publish command

The two mirror paths stay gitignored (`.gitignore:44-46`), and `npm run devlog:publish` force-adds them with `git add -f -A -- <two paths>`. That way a stray `git add -A` anywhere can't stage a mirror.

| Guard | Where |
| --- | --- |
| refuses unless on `main` | `scripts/publish-devlog.mjs:36-38` |
| refuses with anything staged outside the two paths, checked with `--no-renames` before and after `git add` | `scripts/publish-devlog.mjs:26-34`, `:39`, `:52` |
| refuses unless `origin/main..HEAD` is empty, so no earlier local commit rides along | `scripts/publish-devlog.mjs:40-44` |
| skips a path that exists neither on disk nor in the index, since `git add` fails on a pathspec that matches nothing | `scripts/publish-devlog.mjs:47-51` |
| after committing, asserts the diff against `origin/main` lies inside the two paths, else undoes the commit | `scripts/publish-devlog.mjs:57-68` |
| undoes the commit when the push is rejected, so the next run starts clean | `scripts/publish-devlog.mjs:69-76` |

## Unattended publishing

The same day I asked for publishing with no manual step. Now the notebook repository runs `npm run devlog:publish` in GitHub Actions on every push to its `main`. It checks out the notebook and the site, sets `DEVLOG_DIR` to the notebook checkout, and pushes the mirror with a deploy key that can only write to the site repository.

That meant nobody would read a new note before it went public, so cases got a gate of their own. A note under `Cases/`, or one with `type: case-*`, is only published when its frontmatter says `publish: true`. A case without that line is held back like a `publish: false` note and counted in a `held for review` line (`holdReason` in `scripts/sync-devlog.mjs`). The gate looks at the folder as well as the type, so a missing or misspelt `type` can't slip a case through. It doesn't look at `project:`, because 18 cases have no `project:` field. Other note types publish unless they say `publish: false`.

The 24 cases that were already public got `publish: true`, and both case templates default to `publish: false`. The first run in CI printed `held for review: 0` and `devlog: nothing changed, nothing committed`.

## Module breakdown

| Unit | Responsibility |
| --- | --- |
| `loadPatterns` | parse the vault's patterns file; throw on anything ambiguous |
| `hideUnpublished` | drop or mask links to held-back notes; remove emptied sections |
| `maskText` | merged-range masking; for SVGs also on the entity-decoded view |
| `stripSvg` | remove comments, the root `content` attribute and PNG label fallbacks |
| `assertClean` | the backstop: every pattern and every held-back name over every view |
| `syncDevlog` | read and check everything, then write and prune the two targets, then print counts only |
| `publishDevlog` | the git guards above |

## Data flow

1. The sync reads the patterns file and aborts if it's missing, empty or malformed.
2. It reads every note in the published folders. Notes with `publish: false` are recorded as held back and aren't copied.
3. For each published note, it aborts if a pattern matches the file name or slug, or if the source already contains U+2592. Otherwise it drops the private keys, hides held-back links, masks, and runs the backstop.
4. Each SVG that a published note references is stripped, masked and run through the backstop, and a `data:` URI in it aborts the sync.
5. Only then does it write `content/devlog/` and `public/blog/diagrams/`, and prune files that are no longer published.
6. `devlog:publish` commits the two paths and pushes `main`, and Vercel deploys.

## Result

```
notes: 113 copied, 10 skipped, 0 removed; diagrams: 18 copied, 0 removed
redacted: 101 matches in 9 notes and 3 diagrams (0 entity-encoded in SVGs)
held-back links: 21 list lines dropped, 5 links masked, 5 sections removed
```

| Check | Result |
| --- | --- |
| backstop views over the 131 mirror files | 0 hits in every view |
| `npm test` | 27 files, 185 tests |
| live `/sitemap.xml` | 201 URLs, 113 of them note pages |
| two held-back note URLs | 404 |
| held-back stems in the `/blog` HTML | 0 |

## The miss found by the live check

`SITE_URL` in `src/lib/seo.ts:3` was `https://www.kelsonqu.com`. That address went into the repo in 2025 and predates this work. But `www` has no DNS record and it's the apex that serves the site. So every canonical link, `og:url`, `og:image` and sitemap entry pointed at a host that doesn't resolve, and social cards couldn't load their image.

Three PRs, two reviews and 185 tests passed over it because nothing ever resolved the host, and the tests only compared URLs against the constant. The first `dig` of the session, before any code was written, had timed out inside the command sandbox and was never rerun.

```
$ dig +short blog.kelsonqu.com www.kelsonqu.com kelsonqu.com
;; connection timed out; no servers could be reached
```

The verification after the deploy is what caught it.

```
$ for h in kelsonqu.com www.kelsonqu.com; do printf '%s: ' "$h"; dig +short "$h" | tr '\n' ' '; echo; done
kelsonqu.com: 172.67.161.130 104.21.65.89
www.kelsonqu.com:
$ curl -sS -o /dev/null -w '%{http_code} %{remote_ip}\n' https://www.kelsonqu.com/blog
curl: (6) Could not resolve host: www.kelsonqu.com
000
```

The fix pointed `SITE_URL`, `public/robots.txt`, the README link and `src/app/sitemap.test.ts` at the apex, and the checks were run again after the deploy.

```
<link rel="canonical" href="https://kelsonqu.com"/>
og:image fetch: 200 image/png 24878
sitemap www entries: 0
```

## Open points

- Shiki's regex engine (oniguruma wasm) fails under jsdom and that's still open, so `src/lib/devlog.test.ts` is pinned to the node environment (`src/lib/devlog.test.ts:1`) and no component test can render a note. The fix, when such a test is needed, is switching Shiki to its JavaScript regex engine.
- `www.kelsonqu.com` still has no DNS record. Anyone who types it gets nothing, and a CNAME to the apex would fix that.

## Out of scope (YAGNI)

- No Quartz, Fumadocs or Contentlayer dependency, and no Tailwind 4 migration.
- No handling for `<text>` fallbacks inside `<switch>`, since the vault's diagrams don't have any.
- No symlink handling in the two targets.
- Held-back notes aren't rewritten into a publishable form. Releasing one means removing its `publish: false` and running the publish command.

See [[yagni-and-designing-for-present-requirements]].

## Lessons and small tricks

I'd redact at the copy step again, because anything that's only hidden at display time is still sitting in the repo and the HTML. I'd also keep the pattern list with the private source and away from the code it protects, since the list itself names the sensitive terms.

Next time, before I call a file redacted, I'll list every other copy of the text in it, such as frontmatter, embedded editor source, bitmap fallbacks and link targets. All the patterns should collect their ranges from the original text and mask once, since a pattern that runs on another pattern's output is testing different text from what it was written for. And a backstop that reruns the same patterns on the masked text can't find anything new, so it needs to look at other views of the output.

For each note I'd first work out whether the sensitive thing is a term or the whole story, because redaction only solves the first.

A site URL sitting in a constant doesn't show that the host resolves (see [[site-url-constant-is-not-proof-the-host-resolves]] and [[config-on-disk-is-not-config-in-effect]]). Also, `npm ci` inside the command sandbox needs a cache under `$TMPDIR`, which is covered in [[npm-ci-eperm-inside-the-command-sandbox]].

## Related

- [[site-url-constant-is-not-proof-the-host-resolves]]
- [[npm-ci-eperm-inside-the-command-sandbox]]
- [[git-add-multi-pathspec-fails-atomically]]
- [[config-on-disk-is-not-config-in-effect]]
- [[reproduce-before-fixing-verify-after]]
- [[yagni-and-designing-for-present-requirements]]
- [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]
- [[DNS]] · [[SEO]] · [[PR]]
