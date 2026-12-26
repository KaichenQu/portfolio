---
type: case-debug
date: 2026-06-29
tags: [debug, infra, chezmoi]
aliases: [chezmoi decrypt fails, age config disappeared, map has no entry for key, chezmoi init overwrote config, isDarwin not defined]
status: solved
publish: true
---
# decrypt: encryption not configured after adding a chezmoi platform template

My dotfiles are managed by [[chezmoi]], which renders them from templates in a source repo. To tell macOS from Termux I added one more template, for chezmoi's own config file, and after running its init command I hit two errors one after the other. At first no file would render at all, and once that was fixed, the API keys at the end of my shell config could no longer be decrypted.

Both came from that one template. Its whitespace trimming had glued a section header onto the end of a comment line, so the two platform variables never reached chezmoi. And init had rebuilt the whole config from the template, which didn't have the encryption settings I'd once written by hand. Moving the comment and putting the encryption settings into the template fixed it.

![Rewriting one template glued a section header to a comment and erased the hand-written encryption settings, which caused two separate failures.](../../Diagrams/2026-06-29-chezmoi-platform-template-breaks-decryption.generated-config.svg)

## Symptom

The first error said a variable from the new template didn't exist:

```
chezmoi: template: .chezmoiignore:6:10: executing ".chezmoiignore" at <.isDarwin>: map has no entry for key "isDarwin"
```

Once I'd fixed that, the second one appeared:

```
chezmoi: .zshrc: template: dot_zshrc.tmpl:200:40: executing "dot_zshrc.tmpl" at <decrypt>: error calling decrypt: encryption not configured
```

The shell config ends with a line that decrypts a file of API keys. The settings for that came from [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|the previous entry]], and now they had suddenly vanished.

## Cause

Init hadn't reported anything, so for the first error the next thing to look at was the config it had generated:

```
# ...com.termux/files/usr).[data]
    isDarwin = true
    isTermux = false
```

The `[data]` header sits at the end of a comment. In a chezmoi template, a dash inside the closing braces removes the whitespace and newline that follow, and the last line of my platform check was written that way, so it ate the newline too. TOML then reads that whole line as a comment, the two keys below it become unknown top-level keys, and chezmoi's data gets neither.

The second error only showed once the first was gone. Init rewrites the whole generated config from the template, and my template only had the platform section. The encryption section I'd written by hand was gone, so the error was right that encryption wasn't configured. The old file had never been in git either, so git couldn't bring it back.

## Fix

1. The comment now comes after the platform check and before the `[data]` header, and the check ends in `{{- end }}` where it used to end in `{{- end -}}`. The leading dash stays to remove the blank line above, and the trailing one goes so the newline survives.
2. The encryption settings are now at the top of the template. TOML wants top-level keys before any section header, so the line that turns encryption on has to come before both sections.

One of the lost settings was the recipient, the public key that files are encrypted to. The private key file was still on the machine, so the recipient could be derived from it again:

```bash
age-keygen -y ~/.config/chezmoi/key.txt
```

After another init the shell config decrypts correctly and passes a syntax check. Rendering with a temporary config that pretends to be Termux gives the correct Termux branch too.

## Lessons

Before adding a template to a tool whose config was written by hand, copy every section of the old file into it. From then on the template is the only source of that config, and the first init drops whatever it lacks. Here I missed the encryption section.

A generated config that looks fine still has to be checked for whether it takes effect. This one plainly set the macOS variable to true, but the header above it was in the wrong place, so chezmoi never saw it.

A lost age recipient can be derived from the private key again, and as long as the private key survives, old ciphertext can still be decrypted.

## References

- Config template: `.chezmoi.toml.tmpl` in the source repo, which generates `~/.config/chezmoi/chezmoi.toml`
- Settings that were wiped: the `[age]` section with its identity and recipient, now in the template together with `encryption = "age"`
- Which variables chezmoi really has: `chezmoi data --format=json`
- Render check: `chezmoi cat ~/.zshrc`, then `zsh -n` on the result

## Related

- [[chezmoi]] · [[age]] · [[whitespace-trimming]]
- [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]: the previous entry, which set up the encryption settings that got wiped here
- [[config-on-disk-is-not-config-in-effect]]
- [[merge-old-config-before-templating]]
