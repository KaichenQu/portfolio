---
type: case-debug
date: 2026-07-13
tags: [debug, frontend, react, three]
aliases: [重试按钮没反应, useLoader 缓存了错误, 错误卡片闪一下又回来, 点重试不发请求, 3D 模型加载失败]
status: solved
---
# STL 查看器的重试按钮点了没用

网页 demo 里有个看几何模型的 3D 查看器。后端没启动的时候模型加载不出来，查看器会切到错误卡片，上面有「重试」按钮，到这里都对。可是把后端启动起来再点「重试」，卡片闪一下又弹回来，一个新请求都没发出去。

原因是加载模型的库把失败的结果一直存在自己的缓存里，而按钮只重置了 React 组件的状态，碰不到那份缓存。修法是先清掉缓存里的失败结果，再重置组件。不过这个 bug 我没在浏览器里亲眼看到过，当时没有浏览器自动化可用，是代码审查时读库的源码推断出来的，修完也按同样的方式验证。

## 现象

这个 bug 是跟着错误处理一起进来的。整个分支最终审查时发现，查看器根本没做错误处理。加载期间 React 的 Suspense 负责显示占位内容，但它只接「还在加载」的信号，不接真正的错误，所以加载一失败，就直接掉到 Next.js 的默认错误页。审查把这个问题记为重要，要求补上回退界面。

第一次修复是在 3D 画布外面包了错误边界，也就是专门接住下层报错、换成别的内容显示的 React 组件，「重试」按钮就在它的卡片上。lint、11 项测试和构建全绿，然后复审提了个疑问，重试真的能恢复吗。

复现步骤是这样的：

1. 启动前端，后端不启动。
2. 进入几何查看步骤，加载失败，页面显示错误卡片。
3. 启动后端，点「重试」。卡片闪一下又回来，浏览器的 Network 面板里没有新的几何数据请求。

## 根因

我没起浏览器，直接去读装在本地的库源码。加载模型用的是 React Three Fiber 的 `useLoader`，它底下是个叫 suspend-react 的小库，结果都存在组件外面的数组里。成功的结果会过期淘汰，失败的结果永远不会，下次再要同一个文件，它立刻把存着的旧错误再抛一遍：

```js
// suspend-react@0.1.3 index.js:59 — a failed result is written into the cache permanently, with no matching remove
.catch(error => entry.error = error)
// index.js:26 — a later lookup on the same key synchronously re-throws the cached error
if (Object.prototype.hasOwnProperty.call(entry, 'error')) throw entry.error;
```

所以点了重试以后，模型组件重新渲染，还是要同一个文件，缓存抛出旧错误，错误边界接住，卡片又出来了，请求根本没有再发。

```mermaid
flowchart TB
  A["点重试"] --> B["setState hasError=false"]
  B --> C["重新渲染 Model"]
  C --> D["useLoader(STLLoader, url)"]
  D --> E{"命中 globalCache？"}
  E -->|"entry.error 还在"| F["同步抛出旧错误"]
  F --> G["错误边界再次捕获<br/>错误卡片重新出现"]
  E -->|"clear 已清除条目"| H["重新开始加载"]
  classDef bad fill:#7f1d1d,color:#fff
  class F bad
```

## 修复

这个加载函数自带清缓存的入口，按钮现在先调它，再重置状态：

```tsx
onClick={() => {
  // suspend-react caches failures forever; without clearing, useLoader re-throws the same error immediately
  useLoader.clear(STLLoader, this.props.url);
  this.setState({ hasError: false });
}}
```

要清对条目，错误边界得知道文件的 URL，它原来拿不到，所以现在把 URL 传了进去。改密度会让 URL 跟着变，这种情况也核对过，那时整个查看器会重挂，错误边界和模型的 URL 又来自同一轮渲染里的同一个变量，两边不会对不上。lint、测试和构建重跑，依然全绿。

另一个办法是每次重试都强制重挂。我没用，因为那样会丢掉画布和相机状态，而且不清缓存的话，新的查看器照样碰到旧错误。

## 经验

做错误恢复界面，要确认底下的活儿真的重新干了一遍。第一版重试只重置了界面状态。以后凡是带 Suspense 或者缓存的数据源，错误会不会缓存、怎么清，我都要看源码确认，不能靠猜。

没有测试覆盖的路径，检查全绿也说明不了什么。第一次修复提交的时候 lint、测试和构建就全是绿的，因为没有测试覆盖这个组件，类型系统也看不见缓存在运行时怎么表现。

想知道库到底怎么跑，直接读本地装的那个版本的源码。这比翻文档更快更准，文档很少写错误怎么缓存。

## 参考

- 加载函数和缓存：`@react-three/fiber` 的 `useLoader`，suspend-react 0.1.3 的 `globalCache`
- 清掉缓存的加载结果：`useLoader.clear(loader, input)`
- 修好的组件：`components/viz/StlViewer.tsx` 里的 `StlErrorBoundary`
- 提交：`67897d0`（第一次修复）、`1082f76`（第二次修复）

## 相关

- [[zh/Techniques/useloader-failures-are-cached-forever|useloader-failures-are-cached-forever]]
- [[zh/Glossary/R3F|R3F]]
- [[zh/Glossary/regression|regression]]
