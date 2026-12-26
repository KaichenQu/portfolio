---
type: case-design
date: 2026-06-29
tags: [design, infra, chezmoi, git, security]
aliases: [encrypt dotfiles secrets, api keys exposed in git history, keychain vs age, git filter-repo to scrub keys, recover keys on new machine]
status: solved
publish: true
---
# Moving plaintext API keys in the chezmoi repo to age encryption

I was only syncing local edits back into the repo that holds my dotfiles, and found that it had been storing two API keys in plaintext all along. My local shell config had also picked up a third. The repo is private, so nothing was leaking to the public right then, but plaintext keys sitting in git history are still a hazard.

What I ended up doing was encrypting just those three lines with age, a small encryption tool, keeping the ciphertext in the repo, and rewriting the git history to get rid of the old plaintext. All 17 commits were rewritten, and searching the history for each of the three keys now finds 0 commits. I didn't issue new keys, and I accepted the risk that leaves.

These were my constraints going in:

- One macOS machine, and no appetite for installing a pile of tooling over this.
- The keys have to travel with the dotfiles and be recoverable on a new machine.
- Most of the shell config is ordinary settings and only three lines are keys, so turning the whole file into ciphertext and losing its diff is not acceptable.

## Options

| | A: macOS keychain | B: age (picked) | C: a local file chezmoi ignores |
| --- | --- | --- | --- |
| How it works | Keys live in the login keychain, and a chezmoi template reads them | Keys go into the repo as ciphertext, and the private key stays on the machine | Keys move to a separate file that the shell config loads |
| In its favour | Native, nothing to install | Syncs with the repo, and chezmoi supports it natively | Least work, and the keys never enter git |
| Against it | A new machine means loading the keychain again, and there is no backup | One more tool, and a private key to keep safe | Rebuilt by hand on a new machine, and still plaintext locally |

I picked B because what I cared about was that the keys travel with the repo and can be recovered on a new machine. A and C both leave them on one machine with nothing to sync or back them up. B only asks me to keep one private key somewhere separate, and I was fine with installing one extra tool for that.

## Method

chezmoi can encrypt a file when it's added, but that would have turned the whole shell config into ciphertext. So the three lines went into their own encrypted file, and the shell config became a template that decrypts that file and splices it back in:

```bash
chezmoi encrypt secrets.sh > ~/.local/share/chezmoi/encrypted_secrets.sh.age
git mv dot_zshrc dot_zshrc.tmpl
# {{ include "encrypted_secrets.sh.age" | decrypt -}}
```

When the template renders, the private key on the machine decrypts the ciphertext from the repo:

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

After that the old plaintext was replaced throughout the history, and each key was searched for before the force push:

```bash
git filter-repo --replace-text replacements.txt --force   # three plaintext values ==> ***REMOVED***
git log --all -S '<key string>' --oneline | wc -l         # all three should be 0
git push --force origin main
```

git-filter-repo removes the origin remote when it finishes, so that you can't push back to the original repo by accident. Save the URL first and add it back before the push.

## The missed file

After renaming the shell config I put both its old and its new name into the same add, out of habit:

```
git add dot_zshrc dot_zshrc.tmpl encrypted_secrets.sh.age
# fatal: pathspec 'dot_zshrc' did not match any files
```

The old name no longer existed, and one path that matches nothing makes the whole add fail, so the other two files weren't staged either. I didn't notice the fatal line and committed anyway. That commit still had the plaintext in it and didn't have the encrypted file, and I only found out when I searched the committed template and saw the plaintext still there.

The fix was to add only the two files that exist and amend the commit. After that I checked in the commit itself that the template held no plaintext and the encrypted file was there.

## Leftover risk

I didn't reissue the keys. Rewriting history and force pushing only takes care of the branch. The old commits may stay reachable on GitHub by their old hash for a while, and these values did exist in plaintext, so the only way to be completely at ease is to rotate them. I explicitly accepted that.

I also didn't wire up the keychain or the 1Password CLI, since one machine plus age is enough. I can look again if I ever have several machines or a team.

## Lessons

To encrypt only part of a file with chezmoi, move the secret into its own encrypted file and splice it back in the template. Encrypting the whole file costs you a readable diff for all of it.

The age private key has to be backed up separately and must never go into git, because it's the only thing that can decrypt any of this. I keep it outside the source repo, so chezmoi doesn't manage it.

Look at the rendered result before letting chezmoi write it to disk.

Check the git status before committing, or leave the old name of a renamed file out of the add. Here one name that matched nothing meant nothing was staged, and my commit went out without the encrypted file.

## References

- Repo: `github.com:KaichenQu/dotfiles.git`
- Whole-file encryption, not used here: `chezmoi add --encrypt`
- Render check, then write: `chezmoi cat ~/.zshrc`, `chezmoi apply ~/.zshrc`
- Key pair: `age-keygen -o ~/.config/chezmoi/key.txt`, with file mode 600
- What a commit really holds: `git show HEAD:` and `git ls-tree HEAD`

## Related

- [[chezmoi]] · [[age]]
- [[config-on-disk-is-not-config-in-effect]]
- [[reproduce-before-fixing-verify-after]]
- [[git]]: history rewrite, force push
- [[git-add-multi-pathspec-fails-atomically]]
