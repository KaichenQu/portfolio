---
type: case-design
date: 2026-11-09
tags: [design, frontend, nextjs, seo, privacy, redaction, git, vercel]
aliases: [public blog from Obsidian vault, masking company secrets before publish, where to censor sensitive words, devlog sync to portfolio site, canonical url pointed at dead host]
status: solved
publish: true
---
# Publishing a private notebook with redaction at sync time

I wanted to publish this notebook as a blog on my portfolio site. The notebook is private and many of its notes describe systems at work, while the site's code sits in a public repository, where anything committed stays readable in the history even after it's deleted. So sensitive words had to be gone before a note ever reached that repository.

I had one script do all of it. It copies the notes across, masks the sensitive words on the way, and writes nothing at all if any check fails. The first sync published 113 notes and 18 diagrams, and I held back ten notes whose story is itself the sensitive part. The masking held, but the check of the live site found something else: every canonical link pointed at a web address that doesn't exist, which three pull requests, two reviews and 185 tests had missed.

![The script masks the notes in memory and checks ten views of the result before anything is written or published.](../../Diagrams/2026-11-09-publishing-a-private-notebook-with-redaction-at-sync.pipeline.svg)

## Method

1. Everything is read, masked and checked in memory first. Files are written only after every check has passed.
2. A masked word becomes a run of grey blocks, which the page draws as a mosaic. The run is rounded up to a multiple of 4 and capped at 24, so it doesn't give away the exact length of the word.
3. Notes marked as private are never copied. Links to them are removed or masked too, because a link shows the name of the note it points at, and my topic pages put a one-line summary next to each link. There were 26 such links in 16 notes.
4. A last check looks for every sensitive word and every held-back note in the output, and stops the sync if it finds one.

The same text can also sit outside the body of a note. Private fields at the top of a note are dropped. Diagrams carried an editable copy of their source and pictures of their labels, and both are stripped, because replacing text can't reach a picture.

Publishing is one command that commits only the two folders of copied files. It refuses to run off the main branch, or when anything else is staged or waiting to be pushed.

The same day I asked for the manual step to go as well, so now every push to the notebook's main branch runs that command in GitHub Actions. That meant nobody would read a new note before it went public, so cases got a gate of their own: a case is published only when it says so explicitly, and one that says nothing is held for review.

## Two kinds of sensitivity

In some notes only a name, a host or an identifier is private, and a pattern can mask that. In others it's what happened that can't go out, such as who the customer was or how the infrastructure is laid out. A reader could still follow that story with every noun masked, so those notes are held back whole.

| | Before holding notes back | After |
| --- | --- | --- |
| Matches masked | 397 | 101 |
| Notes affected | 18 | 9 |
| Diagrams affected | 8 | 3 |

## Options

| Question | Picked | Rejected |
| --- | --- | --- |
| Where to mask | in the copy script, so the repository and the built pages only ever hold masked text | a blur in the browser, because the real text would still be in the repository and the HTML |
| Where the word list lives | in the private notebook, and the sync stops if it's missing or empty | in the public repository, because the list itself names the sensitive terms |
| Blog layout | Quartz's layout, rebuilt inside my site | Quartz itself, a separate site generator that can't run inside a Next.js app; Fumadocs, which needs Tailwind 4 when the site is on Tailwind 3; Astro Paper, which isn't built on Next.js |

## Gaps found by review

An independent review ran the script on the real notebook and found no leak. It did find several ways the script could let something through without noticing. Two of them were in the masking and the last check.

- The patterns ran one after another, each on the output of the one before. An early mask could remove the context a later pattern needed, so the later one would miss its word. The last check reran the same patterns on the masked text, so it couldn't have seen the miss. Now every pattern is matched against the original text, overlapping matches are merged, and the text is masked once.
- The last check looked only at the raw output, so a word split by a tag or a line break, or written in an encoded form, could pass. Now it checks ten views of each file, the raw one and nine that undo those tricks singly or together.

## Broken site address

The site's own address was stored as a constant with `www` in front. It had been there since 2025, before this work, and `www` has no [[DNS]] record. So every canonical link, social preview image and sitemap entry pointed at a host that doesn't resolve, and social cards couldn't load their picture.

Nothing had caught it because nothing ever resolved the host, and the tests only compared addresses with that same constant. One DNS lookup had been run before any code was written, but it timed out inside the command sandbox and was never run again. The check after the deploy showed it:

```text
curl: (6) Could not resolve host: www.kelsonqu.com
```

The fix pointed everything at the address without `www`. After the next deploy the preview image loaded and the sitemap had no `www` entries left. The `www` address still has no DNS record, so anyone who types it gets nothing.

## Lessons

Mask text at the step that copies it. Anything hidden only at display time is still in the repository and the HTML, so I'd do it the same way again. I'd also keep the word list with the private source, away from the code it protects.

Before calling a file clean, list every other copy of its text. Here those were the fields at the top of the note, the source embedded in diagrams, the pictures of labels, and link targets.

A last check has to look at something the first pass didn't. Rerunning the same patterns on masked text can't find anything new, and here it could not have caught a masking miss.

Decide first whether the sensitive thing is a word or the whole story. Masking only solves the first.

An address in a constant is no proof that the host exists. Three pull requests, two reviews and 185 tests passed over this one, and the check of the live site found it.

## References

- The work: issue #4 and PRs #5, #6, #7 and #8
- The sync: `scripts/sync-devlog.mjs`; the word list: `_meta/redactions.txt`
- The publish command: `npm run devlog:publish`, in `scripts/publish-devlog.mjs`
- The gate for cases: `publish: true` or `publish: false` at the top of the note
- The wrong constant: `SITE_URL` in `src/lib/seo.ts`
- Layout models looked at: Quartz 4 (`jackyzha0/quartz`), fumadocs, timlrx `tailwind-nextjs-starter-blog`, astro-paper
- Still open: Shiki's regex engine fails under jsdom, so no component test can render a note; its JavaScript regex engine would fix that

## Related

- [[site-url-constant-is-not-proof-the-host-resolves]]
- [[npm-ci-eperm-inside-the-command-sandbox]]
- [[git-add-multi-pathspec-fails-atomically]]
- [[config-on-disk-is-not-config-in-effect]]
- [[reproduce-before-fixing-verify-after]]
- [[yagni-and-designing-for-present-requirements]]
- [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]
- [[DNS]] · [[SEO]] · [[PR]]
