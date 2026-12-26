---
type: case-design
date: 2026-06-29
tags: [design, infra, chezmoi, git, security]
aliases: [密钥加密进仓库, 明文 API key, git 历史里清密钥, 换机器恢复密钥, 配置仓库泄密]
status: solved
---
# chezmoi 仓库里的明文 API key 迁到 age 加密

我本来只想把本地改动同步回 dotfiles 仓库，结果发现仓库里一直明文存着两个 API key，本地的 shell 配置里还多出了第三个。仓库是私有的，所以当时 key 并没有公开泄露，不过 git 历史里一直留着明文 key，总归是个隐患。

最后我用 age 这个加密工具，只把这三行 key 加密，密文放进仓库，再重写 git 历史，把旧的明文清掉。17 个提交全部重写了，再到历史里逐个搜这三个 key，搜到的提交都是 0 个。我没有重新签发 key，这样留下的风险我接受了。

动手之前有这几条限制：

- 只有 1 台 macOS 机器，不想为此装一堆工具。
- key 要跟着 dotfiles 走，换机器能恢复。
- shell 配置大部分是普通设置，只有 3 行是 key，要是把整份文件都变成密文，就没法看 diff 了，这个我不能接受。

## 选型

| | A：macOS 钥匙串 | B：age 加密（选定） | C：让 chezmoi 忽略的本地文件 |
| --- | --- | --- | --- |
| 做法 | key 存进登录钥匙串，chezmoi 模板去读 | key 以密文进仓库，私钥留在本地 | key 挪到单独的文件，由 shell 配置加载 |
| 好处 | 系统原生，不用装东西 | 随仓库同步，chezmoi 原生支持 | 改动最小，key 不进 git |
| 代价 | 换机器要重新填钥匙串，也没有备份 | 多装个工具，还要保管好私钥 | 换机器要手动重建，本地还是明文 |

我选 B，因为我在意的是 key 跟着仓库走，换机器能恢复。A 和 C 都把 key 留在一台机器上，既不同步也没有备份。B 只要求我另外保管好私钥，还要多装个工具，这我能接受。

## 做法

chezmoi 在添加文件的时候可以直接加密，但那样整份 shell 配置都会变成密文。所以我把三行 key 拆成单独的加密文件，再把 shell 配置改成模板，chezmoi 渲染模板的时候会解密那个加密文件，把 key 拼回去：

```bash
chezmoi encrypt secrets.sh > ~/.local/share/chezmoi/encrypted_secrets.sh.age
git mv dot_zshrc dot_zshrc.tmpl
# {{ include "encrypted_secrets.sh.age" | decrypt -}}
```

解密用的是留在本地的私钥，密文在仓库里：

```mermaid
flowchart LR
  K["~/.config/chezmoi/key.txt<br/>age 私钥（不进 git）"]
  E["encrypted_secrets.sh.age<br/>密文（存于仓库）"]
  T["dot_zshrc.tmpl<br/>include | decrypt"]
  Z["~/.zshrc<br/>明文 export"]
  E --> T
  K -. 解密 .-> T
  T -- chezmoi apply --> Z
```

接着把历史里的旧明文全部替换掉，逐个搜一遍 key，再 force push：

```bash
git filter-repo --replace-text replacements.txt --force   # three plaintext values ==> ***REMOVED***
git log --all -S '<key string>' --oneline | wc -l         # all three should be 0
git push --force origin main
```

git-filter-repo 跑完会把 origin 这个远端删掉，防止误推回原仓库，所以要先记下 URL，推之前再加回来。

## 漏提交

给 shell 配置改完名，我顺手把新旧两个文件名写进了同一条 add：

```
git add dot_zshrc dot_zshrc.tmpl encrypted_secrets.sh.age
# fatal: pathspec 'dot_zshrc' did not match any files
```

旧文件名已经不存在了，而只要有一个路径匹配不到，整条 add 就会失败，所以另外两个文件也没有暂存。我没留意那行 fatal 就提交了，结果提交里还是明文，加密文件也没进去。直到后来去搜提交里的模板，我才发现明文还在。

修的时候只 add 真正存在的那两个文件，再改写刚才的提交，最后直接查提交里的内容，确认模板里没有明文了，加密文件也在。

## 剩余风险

我没重新签发 key。重写历史再 force push，改的只是分支，旧提交在一段时间内可能还能用旧哈希从 GitHub 访问到，而且这些 key 确实以明文存在过，所以想彻底放心只能轮换 key。我清楚有这个风险，还是接受了。

我也没有接钥匙串和 1Password CLI，因为只有一台机器，用 age 已经够了，等真有多台机器或者要给团队用的时候再考虑。

## 经验

只想用 chezmoi 加密文件的一部分，就把秘密拆成单独的加密文件，再在模板里拼回去。整份文件都加密的话，整份的 diff 就没法看了。

age 私钥必须单独备份，绝不能进 git，因为只有它能解密。我把它放在源仓库外面，chezmoi 就不会管它。

先看一眼渲染结果，确认没问题再让 chezmoi 写盘。

提交前先看 git 状态，或者 add 的时候别带上已经改掉的旧文件名。这次就是因为旧文件名匹配不到，什么都没暂存，结果提交里漏了加密文件。

## 参考

- 仓库：`github.com:KaichenQu/dotfiles.git`
- 整份文件加密，这次没用：`chezmoi add --encrypt`
- 先看渲染再写盘：`chezmoi cat ~/.zshrc`、`chezmoi apply ~/.zshrc`
- 生成密钥对：`age-keygen -o ~/.config/chezmoi/key.txt`，文件权限 600
- 核对提交里到底有什么：`git show HEAD:` 和 `git ls-tree HEAD`

## 相关

- [[zh/Glossary/chezmoi|chezmoi]] · [[zh/Glossary/age|age]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Cheatsheets/git|git]]：历史重写、force push
- [[zh/Agents/git-add-multi-pathspec-fails-atomically|git-add-multi-pathspec-fails-atomically]]
