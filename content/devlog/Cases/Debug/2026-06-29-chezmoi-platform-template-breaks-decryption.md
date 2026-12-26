---
type: case-debug
date: 2026-06-29
tags: [debug, infra, chezmoi]
aliases: [chezmoi decrypt fails, age config disappeared, map has no entry for key, chezmoi init overwrote config, isDarwin not defined]
status: solved
publish: true
---
# decrypt: encryption not configured after adding a chezmoi platform template

## Symptom
I was adding platform detection (macOS / Termux) to [[chezmoi]], which meant a new config template, `.chezmoi.toml.tmpl`, that computes `isDarwin` and `isTermux`. When I verified it after `chezmoi init`, I hit two errors one after the other. Both came from that one template rewrite: whitespace trimming had glued the `[data]` header onto a comment line, and `chezmoi init` had regenerated the config without my hand-written `[age]` block. Moving the comment and putting the encryption settings into the template fixed it.

![A single template rewrite glued the data header to a comment and erased the hand-written age block, causing two separate failures.](../../Diagrams/2026-06-29-chezmoi-platform-template-breaks-decryption.generated-config.svg)

At first no file would render at all:

```
chezmoi: template: .chezmoiignore:6:10: executing ".chezmoiignore" at <.isDarwin>: map has no entry for key "isDarwin"
```

Once I'd fixed that, the second error appeared:

```
chezmoi: .zshrc: template: dot_zshrc.tmpl:200:40: executing "dot_zshrc.tmpl" at <decrypt>: error calling decrypt: encryption not configured
```

`.zshrc` ends with `{{ include "encrypted_secrets.sh.age" | decrypt }}` to decrypt the API keys, and the decryption config had suddenly vanished.

## Reproduction
The source repo `~/.local/share/chezmoi` had no config template to begin with. The config was hand-written at `~/.config/chezmoi/chezmoi.toml`, with the `[age]` block left there by the previous entry, [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]. After adding `.chezmoi.toml.tmpl`:

```bash
chezmoi init        # regenerates ~/.config/chezmoi/chezmoi.toml from the template
chezmoi cat ~/.zshrc
```

## Investigation timeline

1. The first error, `map has no entry for key "isDarwin"`, meant `.isDarwin` never reached data, but `chezmoi init` hadn't reported anything, so the next thing to look at was the generated config:

   ```bash
   cat ~/.config/chezmoi/chezmoi.toml
   chezmoi data --format=json | python3 -c "import json,sys; d=json.load(sys.stdin); print({k:d.get(k) for k in ['isDarwin','isTermux']})"
   ```

   It printed this:

   ```
   # ...com.termux/files/usr).[data]
       isDarwin = true
       isTermux = false
   ```
   ```
   {'isDarwin': None, 'isTermux': None}
   ```

   So `[data]` had been glued onto the end of a comment line. My template starts with a few lines of `{{- ... -}}` detection logic followed by a comment, and the `-}}` on the last `{{- end -}}` had eaten the newline after it too, which put `[data]` directly behind `# ...usr).`. TOML reads the whole line as a comment, the two keys turn into unknown top-level keys, data gets neither of them, and `.isDarwin` has no entry. In short, chezmoi template [[whitespace-trimming]] had eaten the structure.

2. I fixed the template by moving the comment after the detection logic and before `[data]`, and changing the last end to `{{- end }}`. The leading `-` stays so the blank line above goes away, and the trailing `-` goes so the newline survives. Then I ran it again:

   ```bash
   chezmoi init
   chezmoi data --format=json | grep -E 'isDarwin|isTermux'   # isDarwin=true isTermux=false, correct now
   zsh -n <(chezmoi cat ~/.zshrc)
   ```

   The first error was gone, and the second one showed up, `decrypt: encryption not configured`.

3. That sent me back to what those two `chezmoi init` runs had actually done. They rewrote the whole of `~/.config/chezmoi/chezmoi.toml` from my new template, and the template only had `[data]`, not the `[age]` block I'd written by hand. Recipient and identity were both gone, so the error was right that decryption wasn't configured.

4. Then I had to get the age config back. The identity file `key.txt` was still in `~/.config/chezmoi/`, so I could derive the recipient from it again:

   ```bash
   age-keygen -y ~/.config/chezmoi/key.txt
   # age1uf6w080k5sqjv48ey20ykklkljx7lmp8pjtrvga4c3498rwch4zqkav84h
   ```

   Git also confirmed that the old config had never been tracked and held no other settings, it had only been introduced in the encryption commit:

   ```bash
   git log --oneline -- '*chezmoi.toml*'   # empty, never tracked
   ```

## Root cause
Adding a config template and then running `chezmoi init` set off two independent problems at once.

Template [[whitespace-trimming]] (`-}}`) pulled the `[data]` table header onto the end of a comment line, so TOML parsed it in the wrong place and data lost both keys.

Separately, `chezmoi init` rewrites the whole generated config from the config template. My config had been hand-written and the template had no `[age]` block, so one init run wiped out the encryption settings. The hand-written file wasn't in git, so git couldn't bring it back, and the recipient had to be rebuilt from `key.txt`.

## Fix
In `~/.local/share/chezmoi/.chezmoi.toml.tmpl`:

- Comment after the logic, before `[data]`; `{{- end }}` at the end (see timeline step 2).
- Put `encryption = "age"` and `[age]` at the top of the template. The identity is `{{ .chezmoi.homeDir }}/.config/chezmoi/key.txt` and the recipient is restored to `age1uf6w0...`. TOML top-level keys must come before any table header, so `encryption` goes above both `[age]` and `[data]`.

After rerunning `chezmoi init`, `chezmoi cat ~/.zshrc` decrypts correctly and `zsh -n` passes. Rendering with a temporary config that simulates `isDarwin=false` / `isTermux=true` gives the correct Termux branch too.

## Lessons
When you add a template to a tool whose config you used to write by hand, the template becomes the only source of that config. Next time I'll copy every section of the old file into it before switching (the one I missed here was `[age]`), otherwise the first `init` drops it. See [[merge-old-config-before-templating]].

A generated config that looks fine still has to be checked for whether it takes effect. This one plainly said `isDarwin = true`, but `[data]` was in the wrong place, so data never saw it. See [[config-on-disk-is-not-config-in-effect]].

If you lose an age recipient, `age-keygen -y <identity>` derives it from the identity again, and as long as the private key survives, old ciphertext can still be decrypted. See [[age]].

## Related
- [[chezmoi]] [[age]] [[whitespace-trimming]]
- [[2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]] — the previous entry; the age config it set up is exactly what got wiped here
- [[config-on-disk-is-not-config-in-effect]]
- [[merge-old-config-before-templating]]
