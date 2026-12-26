---
type: trick
date: 2026-06-29
tags: [infra, chezmoi]
aliases: [chezmoi init wipes config, keep handwritten settings, switching to generated config]
---
# Merge the old config into the template before switching to template generation

When a tool's config starts out as a hand-written file and you switch it to template generation (e.g. adding a `.chezmoi.toml.tmpl` for [[chezmoi]]), the first `init`/`generate` overwrites that file entirely with the template's output. So before doing that, I merge every section of the hand-written config into the template, including encrypted blocks, source paths and the various toggles. Otherwise it gets wiped out on the first run, and since the hand-written file usually isn't in git, there's no getting it back.

![The first chezmoi init takes its entire output from the template, so the template must carry the existing configuration sections.](../Diagrams/merge-old-config-before-templating.first-generation.svg)

## Related
- [[chezmoi]]
- [[2026-06-29-chezmoi-platform-template-breaks-decryption]]
