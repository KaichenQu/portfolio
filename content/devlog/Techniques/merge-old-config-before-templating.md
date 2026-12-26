---
type: trick
date: 2026-06-29
tags: [infra, chezmoi]
aliases: [chezmoi init wipes config, keep handwritten settings, switching to generated config]
---
# Merge the old config into the template before switching to template generation

Some tools start out with a config file written by hand and later get a template that generates it, which is what happens when you add a config template to [[chezmoi]]. The first time the tool generates the file, it overwrites the whole thing with the template's output. Anything the template doesn't contain is gone, and since the hand-written file usually isn't in git, there's no getting it back.

So before switching, I merge every section of the hand-written config into the template, including encrypted blocks, source paths and the various toggles.

![The first generation takes its whole output from the template, so the template has to carry every section of the old config.](../Diagrams/merge-old-config-before-templating.first-generation.svg)

## References

- In chezmoi the template is `.chezmoi.toml.tmpl`, and the overwrite happens on the first `chezmoi init`

## Related

- [[chezmoi]]
- [[2026-06-29-chezmoi-platform-template-breaks-decryption]]
