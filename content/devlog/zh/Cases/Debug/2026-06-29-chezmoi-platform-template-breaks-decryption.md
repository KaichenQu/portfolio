---
type: case-debug
date: 2026-06-29
tags: [debug, infra, chezmoi]
aliases: [chezmoi 解密失败, age 配置没了, chezmoi init 覆盖配置, 模板变量找不到, dotfiles 密钥解不开]
status: solved
---
# chezmoi 加上平台模板后报 decrypt: encryption not configured

我的 dotfiles 用 [[zh/Glossary/chezmoi|chezmoi]] 管理，它拿源仓库里的模板渲染出各个配置文件。为了区分 macOS 和 Termux，我又加了份模板，用来生成 chezmoi 自己的配置，跑完 init 一验证，接连碰到两个错。起初所有文件都渲染不出来，修好以后，shell 配置末尾的 API key 又解不开了。

两个错都是这份模板惹的。模板的空白裁剪把段标题粘到了注释行末尾，两个平台变量就没进到 chezmoi 里。init 又按模板重写了整份配置，而我以前手写的加密设置不在模板里，就这么抹掉了。把注释挪个位置，再把加密设置写进模板，就都好了。

![改写模板时，段标题粘到了注释后面，手写的加密设置也抹掉了，于是出了两个互不相干的故障。](../../Diagrams/2026-06-29-chezmoi-platform-template-breaks-decryption.generated-config.svg)

## 现象

第一个错说新模板里的变量不存在：

```
chezmoi: template: .chezmoiignore:6:10: executing ".chezmoiignore" at <.isDarwin>: map has no entry for key "isDarwin"
```

修好以后冒出第二个：

```
chezmoi: .zshrc: template: dot_zshrc.tmpl:200:40: executing "dot_zshrc.tmpl" at <decrypt>: error calling decrypt: encryption not configured
```

shell 配置末尾有一行，负责解密存着 API key 的文件。这套加密设置是[[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|上一篇]]里留下来的，这时候却突然没了。

## 根因

init 自己没报错，所以第一个错要去看它生成出来的配置：

```
# ...com.termux/files/usr).[data]
    isDarwin = true
    isTermux = false
```

`[data]` 这个段标题跑到了注释行末尾。chezmoi 模板的右括号里带短横线，就会把后面的空白和换行一起去掉，我的平台判断最后一行正好是这么写的，换行也给吞了。TOML 把整行当成注释，下面两个 key 成了不认识的顶层 key，chezmoi 的数据里自然没有它们。

第二个错要等第一个修好了才露出来。init 会按模板重写整份配置，而我的模板里只有平台那一段，手写的加密那段没了，所以报错说没配加密，一点没错。旧文件从来没进过 git，也没法从 git 里找回来。

## 修复

1. 注释挪到平台判断之后、`[data]` 之前，判断的结尾从 `{{- end -}}` 改成 `{{- end }}`。前面的短横线留着，用来消掉上方的空行，后面的去掉，换行就保住了。
2. 加密设置放到模板最上面。TOML 的顶层 key 必须写在所有段标题之前，所以打开加密的那一行要排在两个段的前面。

丢掉的设置里有 recipient，就是加密时用的公钥。私钥文件还在机器上，可以从它重新推出来：

```bash
age-keygen -y ~/.config/chezmoi/key.txt
```

再跑一次 init，shell 配置解密正常，语法检查也过了。用临时配置假装成 Termux 来渲染，走的也是正确的 Termux 分支。

## 经验

给原先手写配置的工具加模板，要先把旧文件里的每一段都搬进去。从那以后模板就是配置的唯一来源，模板里没有的，第一次 init 就会丢掉，这次我漏的是加密那段。

生成的配置看着没问题，还得验它生没生效。这次文件里明明写着 macOS 变量为真，可上面的段标题放错了位置，chezmoi 就读不到。

age 的 recipient 丢了，可以从私钥推回来，只要私钥还在，以前的密文就都还能解开。

## 参考

- 配置模板：源仓库里的 `.chezmoi.toml.tmpl`，生成 `~/.config/chezmoi/chezmoi.toml`
- 抹掉的设置：`[age]` 段里的 identity 和 recipient，现在跟 `encryption = "age"` 一起写在模板里
- 查 chezmoi 实际拿到了哪些变量：`chezmoi data --format=json`
- 看渲染结果：`chezmoi cat ~/.zshrc`，再用 `zsh -n` 查语法

## 相关

- [[zh/Glossary/chezmoi|chezmoi]] · [[zh/Glossary/age|age]] · [[zh/Glossary/whitespace-trimming|whitespace-trimming]]
- [[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|2026-06-29-chezmoi-plaintext-secrets-to-age-encryption]]：上一篇，这次抹掉的加密设置就是那时配好的
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Techniques/merge-old-config-before-templating|merge-old-config-before-templating]]
