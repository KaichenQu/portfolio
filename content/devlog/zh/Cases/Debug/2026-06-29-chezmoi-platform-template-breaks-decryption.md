---
type: case-debug
date: 2026-06-29
tags: [debug, infra, chezmoi]
aliases: [chezmoi 解密失败, age 配置没了, chezmoi init 覆盖配置, 模板变量找不到, dotfiles 密钥解不开]
status: solved
---
# chezmoi 加上平台模板后报 decrypt: encryption not configured

我的 dotfiles 用 [[zh/Glossary/chezmoi|chezmoi]] 管理，它拿源仓库里的模板渲染出各个配置文件。为了区分 macOS 和 Termux，我又加了份模板，用来生成 chezmoi 自己的配置文件，结果跑完它的 init 命令，接连碰到两个错。先是所有文件都渲染不出来，修好以后，shell 配置末尾的那些 API key 又解不了密了。

两个错都出在这份新模板上。模板里有个写法会把后面的换行去掉，段标题就接到了注释行的末尾，区分平台用的两个变量 chezmoi 也就没读到。另外，init 会按模板重写整份配置，而我以前手写的加密设置没有写进模板，所以一跑就没了。把注释挪个位置，再把加密设置写进模板，两个错就都好了。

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

shell 配置末尾有一行，会去解密存着 API key 的那个文件。解密要用的设置是[[zh/Cases/Design/2026-06-29-chezmoi-plaintext-secrets-to-age-encryption|上一篇]]里配好的，这时候却突然没了。

## 根因

init 跑的时候没有报错，所以要查第一个错，就得去看它生成的配置：

```
# ...com.termux/files/usr).[data]
    isDarwin = true
    isTermux = false
```

`[data]` 这个段标题跑到注释行的末尾去了。chezmoi 模板的右括号里要是带短横线，就会把后面的空白和换行一起去掉，而我写的平台判断，最后一行正好带着短横线，所以换行也没了。TOML 会把这一整行当成注释，下面两个 key 就成了 chezmoi 不认识的顶层 key，它读到的数据里自然没有这两个变量。

第一个错修好以后，第二个才露出来。init 会按模板重写整份配置，而我的模板里只有平台那一段，手写的加密那段就丢了，所以报错说没配加密，说的是实情。旧的配置文件又从来没有提交进 git，没法从 git 里找回来。

## 修复

1. 把注释挪到平台判断之后、`[data]` 之前，再把判断的结尾从 `{{- end -}}` 改成 `{{- end }}`。前面的短横线留着，用来去掉上面的空行，后面的短横线删掉，这样换行就能留下来。
2. 把加密设置放到模板最上面。TOML 的顶层 key 必须写在所有段标题之前，所以打开加密的那一行要排在两个段的前面。

丢掉的设置里有 recipient，也就是加密时用的公钥。不过私钥文件还在机器上，可以用它把公钥重新算出来：

```bash
age-keygen -y ~/.config/chezmoi/key.txt
```

再跑一次 init，shell 配置里的 key 能正常解密了，语法检查也过了。另外用临时配置假装成 Termux 渲染了一遍，走的也是正确的 Termux 分支。

## 经验

配置原来是手写的，要改成用模板生成，就得先把旧文件里的每一段都搬进模板。因为从那以后，配置就全靠模板生成，模板里没写的，第一次 init 就会丢掉。这次我漏掉的是加密那段。

生成出来的配置看着没问题，也还是要检查它有没有生效。这次文件里明明把 macOS 那个变量设成了 true，可是上面的段标题位置不对，chezmoi 就没有读到。

age 的 recipient 丢了，可以用私钥重新算出来。只要私钥还在，以前加密的文件也都还能解开。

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
