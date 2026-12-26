---
type: case-design
date: 2026-06-29
tags: [design, infra, chezmoi, git, security]
aliases: [encrypt dotfiles secrets, api keys exposed in git history, keychain vs age, git filter-repo to scrub keys, recover keys on new machine]
status: solved
publish: true
---
# Moving plaintext API keys in the chezmoi repo to age encryption

## Background and constraints

I only meant to run `chezmoi status` so I could sync my local edits back into the dotfiles source repo, but it showed 5 files newer locally than in the source, while the source repo's git tree was clean. `chezmoi diff` showed that my local `.zshrc` had picked up an `APIROUTER_API_KEY` line, and that turned up something else too, which was that the source repo's `dot_zshrc` had been storing `DEEPSEEK_API_KEY` and `ODYSSEUS_API_TOKEN` in plaintext all along.

I checked with `gh repo view` that `github.com:KaichenQu/dotfiles.git` is private, so nothing was leaking to the public right then, but plaintext keys sitting in git history are still a hazard. What I ended up doing was encrypting just those key lines into the repo with age and rewriting history to get rid of the old plaintext.

These were my constraints going in:

- One macOS machine, and no appetite for installing a pile of tooling over this.
- The keys have to travel with the dotfiles and be recoverable on a new machine.
- Most of `.zshrc` is ordinary config and only three lines are keys; turning the whole file into unreadable ciphertext and losing its diff is not acceptable.

## Candidate options

There were three ways to go that would really work.

### Option A: macOS keychain plus a chezmoi template

I could put the keys in the login keychain with `security add-generic-password` and pull them into `dot_zshrc.tmpl` through chezmoi's built-in `keyring` function. It's native to the system and there's nothing extra to install, but the keys don't travel with the repo, so a new machine means loading the keychain all over again, and the keys have no backup anywhere.

### Option B: age encryption

Here I'd `brew install age` (age is a small encryption tool), generate a keypair and set `encryption = "age"` in chezmoi, so the keys go into the repo as ciphertext and the age private key stays on the machine. The ciphertext syncs with the repo, a new machine only needs the private key to decrypt it, and chezmoi supports it natively. The price is one more tool, and one more private key I have to keep safe.

### Option C: split into `~/.zshrc.local` and have chezmoi ignore it

Here the keys move to a local file that `.zshrc` sources, and `.chezmoiignore` excludes it. It's the least work and the keys never enter git, but they fall outside chezmoi, so I'd have to rebuild them by hand on a new machine, and locally they'd still be plaintext.

## Decision

I went with option B, age encryption, because the thing I cared about was that "the keys have to travel with the repo and be recoverable on a new machine". A and C both leave the keys on one machine with nothing to sync them or back them up, while B puts the ciphertext in the repo and only asks me to keep one age private key somewhere separate. I was fine with installing one extra tool, `age`, for that.

For the old keys already exposed in history, I chose to rewrite history with `git filter-repo` and didn't issue new keys. What that costs is under "Not done" below.

## Implementation

I wanted to encrypt a few lines and leave the rest of the file alone, so I didn't use `chezmoi add --encrypt`, which would have turned all of `.zshrc` into ciphertext. Instead the three `export` lines go into their own encrypted fragment, and the template decrypts it and splices it back in at render time.

```bash
# 1. Tooling and keys
brew install age git-filter-repo
age-keygen -o ~/.config/chezmoi/key.txt    # private key, chmod 600, outside the source dir
# chezmoi.toml: encryption="age" + [age] identity/recipient(public key)

# 2. Encrypt the three keys into a single fragment
chezmoi encrypt secrets.sh > ~/.local/share/chezmoi/encrypted_secrets.sh.age

# 3. Templatize dot_zshrc: drop the three plaintext lines, append the decrypt
git mv dot_zshrc dot_zshrc.tmpl
# {{ include "encrypted_secrets.sh.age" | decrypt -}}

# 4. Check the render, then apply
chezmoi cat ~/.zshrc   # confirm the three keys decrypt correctly
chezmoi apply ~/.zshrc
```

When the template renders, the age private key on the machine decrypts the ciphertext from the repo:

```mermaid
flowchart LR
  K["~/.config/chezmoi/key.txt<br/>age private key (not in git)"]
  E["encrypted_secrets.sh.age<br/>ciphertext (in the repo)"]
  T["dot_zshrc.tmpl<br/>include | decrypt"]
  Z["~/.zshrc<br/>plaintext export"]
  E --> T
  K -. decrypt .-> T
  T -- chezmoi apply --> Z
```

## Wrong turn: one missing pathspec voids the whole git add

After `git mv dot_zshrc dot_zshrc.tmpl`, out of habit I put both the old and the new name into the same add:

```
git add dot_zshrc dot_zshrc.tmpl encrypted_secrets.sh.age
# fatal: pathspec 'dot_zshrc' did not match any files
```

`dot_zshrc` had been renamed and no longer existed, and that one pathspec that matched nothing was enough to make the whole `git add` fatal, so the other two files weren't staged either. I didn't notice the fatal line and committed anyway. The commit only carried what `git mv` had left in the index, so the plaintext was still in it and the encrypted file wasn't. I only found out when I ran `git show HEAD:dot_zshrc.tmpl | grep` and saw the plaintext still there.

The fix was to run `git add dot_zshrc.tmpl encrypted_secrets.sh.age` on its own and then `git commit --amend`. After that I used `git show HEAD:` to confirm the template held no plaintext, and `git ls-tree HEAD` to confirm the encrypted file was in the tree.

There's a second small trap, which is that `git filter-repo` removes the `origin` remote when it finishes, so you can't push back to the original repo by accident. So save the URL first, add it back with `git remote add` after the run, and then force push.

`git filter-repo` cleans the history, then each plaintext string gets searched for before the force push:

```bash
git filter-repo --replace-text replacements.txt --force   # three plaintext values ==> ***REMOVED***
git log --all -S '<key string>' --oneline | wc -l         # all three should be 0
git push --force origin main
```

All 17 commits were rewritten, searching for each of the three plaintext strings turned up 0 commits, and the force push went through.

## Not done (YAGNI)

I didn't reissue the keys. Rewriting history and force pushing only takes care of the branch, and the old commits may stay reachable on GitHub by their old SHA for a while, and these values did exist in plaintext. The only way to be completely at ease is to rotate them, and I explicitly accepted that leftover risk.

I kept everyday state churn like `.claude/plugins/*.json` out of the commits and only touched files related to the keys. I also didn't wire up the keychain or the 1Password CLI, since one machine plus age is enough, and I can look again if I ever have several machines or a team.

## Lessons and tricks

To encrypt only part of a file with chezmoi, pull the secret out into its own encrypted fragment (`chezmoi encrypt` → `encrypted_*.age`) and splice it back in the template with `{{ include "..." | decrypt }}`. If you use `--encrypt` on the whole file, you lose a readable diff for all of it.

The age private key `key.txt` is the only thing that can decrypt any of this, so it has to be backed up separately and must never go into git. I keep it in `~/.config/chezmoi/` and not in the source dir, so chezmoi doesn't manage it.

After a change, look at the render with `chezmoi cat` first and only then let `chezmoi apply` write it to disk. Don't apply straight away. See [[reproduce-before-fixing-verify-after]].

My commit lost a file because a single pathspec that matches nothing makes `git add` fatal and stages nothing at all. Next time I'd check `git status` before committing, or leave the renamed old name out of the add. I wrote that up in [[git-add-multi-pathspec-fails-atomically]].

## Related

- [[chezmoi]] [[age]]
- [[config-on-disk-is-not-config-in-effect]]
- [[git]] — history rewrite, force push
- [[git-add-multi-pathspec-fails-atomically]]
