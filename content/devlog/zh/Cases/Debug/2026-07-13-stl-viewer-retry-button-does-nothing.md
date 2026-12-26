---
type: case-debug
date: 2026-07-13
tags: [debug, frontend, react, three]
aliases: [重试按钮没反应, useLoader 缓存了错误, 错误卡片闪一下又回来, 点重试不发请求, 3D 模型加载失败]
status: solved
---
# STL 查看器的重试按钮点了没用

## 现象

给 demo-v0.2 的 Three.js STL 查看器加错误处理的时候，引入了个 bug。后端没起的时候几何数据加载失败，错误边界也正常切到了错误卡片，可是把后端启动起来再点「重试」，卡片只闪一下就又弹回来，一个新请求都没发出去。

原因是依赖库把失败的加载结果一直缓存着，重置组件状态清不掉它，所以修法是重试的时候先清缓存再重置状态。不过这个 bug 我没在浏览器里亲眼看到过，当时没有浏览器自动化可用，是代码审查时翻依赖源码推断出来的，修完也按同样的方式验证。

## 复现

1. 前端开在 3000，8000 上的后端不启动。
2. 进入几何查看步骤，`useLoader(STLLoader, url)` 失败，页面显示错误卡片。
3. 启动后端，点「重试」。卡片闪一下又回来，Network 面板没有新的几何数据请求。

## 排查过程

1. 整个分支最终审查时发现 `StlViewer` 根本没做错误处理。`useLoader` 在 `<Suspense>` 里抛出的是真实错误，而 Suspense 只接 promise，整棵树又没有错误边界，所以最后直接掉到 Next.js 默认错误页。审查把这个问题记为 Important，要求补回退界面。

2. 第一次修复是 commit `67897d0`，写了个类组件 `StlErrorBoundary` 包住 `<Canvas>`。回退卡片带「重试」按钮，onClick 里只调了 `this.setState({ hasError: false })`，`pnpm lint`、`pnpm test`（11 项）和 `pnpm build` 全绿。

3. 复审时的疑问是重试能不能真的恢复。我没起浏览器，直接去看装在本地的依赖源码，`@react-three/fiber` 的 `useLoader` 基于 suspend-react，缓存放在模块级数组 `globalCache` 里。关键是这两行：

   ```js
   // suspend-react@0.1.3 index.js:59 — a failed result is written into the cache permanently, with no matching remove
   .catch(error => entry.error = error)
   // index.js:26 — a later lookup on the same key synchronously re-throws the cached error
   if (Object.prototype.hasOwnProperty.call(entry, 'error')) throw entry.error;
   ```

   成功路径会按存活时间淘汰缓存，错误路径却完全没有淘汰机制。所以点重试之后，`setState` 触发重渲染，`Model` 再调一次 `useLoader(STLLoader, url)`，key 还是 `[STLLoader, url]`，于是命中缓存同步抛出旧错误，错误边界立刻又触发 `getDerivedStateFromError`。重试按钮只重置了 React 状态，底层的 fetch 根本没再发。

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

4. 接着找清缓存的入口，`useLoader` 自带 `useLoader.clear(loader, input)`，它内部拼出同样的 `[STLLoader, url]` key，找到对应条目调 `entry.remove()`。错误边界要调它就得拿到 `url`，可它原来只接 `children`，所以得把 `url` 作为 prop 显式传进去。

5. 第二次修复是 commit `1082f76`，之后核对了三件事。一是 clear 和 setState 的顺序，点击回调里先同步跑 clear。二是改密度导致 url 变化的情况，这时外层 `<StlViewer key={url}>` 会重挂整棵树，错误边界和 `Model` 的 `url` 又来自同一轮渲染的同一个变量，所以不会出现错误边界拿旧 url、`Model` 加载新 url 的错位。三是重跑 lint / test / build，依然全绿。

## 根因

suspend-react 会永久缓存失败的 promise 结果，写进 `entry.error` 之后没有淘汰路径，此后相同 key 的每次调用都会同步重抛缓存里的错误。重置 React 组件状态清不掉模块级缓存，所以点「重试」只是让错误边界立刻再接住同一个错误。

## 修复

从 `components/viz/StlViewer.tsx:18` 开始的 `StlErrorBoundary` 加上了 `url: string` prop，`components/viz/StlViewer.tsx:34` 的重试 onClick 现在先清缓存，再重置状态：

```tsx
onClick={() => {
  // suspend-react caches failures forever; without clearing, useLoader re-throws the same error immediately
  useLoader.clear(STLLoader, this.props.url);
  this.setState({ hasError: false });
}}
```

我没用「改 key 强制重挂」的方案，因为那样会丢掉 Canvas 和相机状态，而且不清缓存的话，新实例用同样的 key 照样命中旧错误。

## 经验

第一版重试只重置了 UI 状态，我下次做错误恢复界面，会先确认底层副作用真的会重新执行。凡是带 Suspense 或缓存的数据源，比如 useLoader 和各类 suspense query 库，错误会不会缓存、怎么清，我都要看源码确认，不能靠猜。

这类 bug 靠 lint / test / build 全绿是完全看不出来的，因为没有测试覆盖这个组件，类型系统也看不见运行时的缓存语义，第一次修复提交的时候三项就全是绿的。

想知道库到底怎么跑，直接读 `node_modules` 里实际装的版本，比翻文档更快更准，文档很少写错误缓存的细节。简记见 [[zh/Techniques/useloader-failures-are-cached-forever|useloader-failures-are-cached-forever]]。

## 相关

- [[zh/Techniques/useloader-failures-are-cached-forever|useloader-failures-are-cached-forever]]
- [[zh/Glossary/R3F|R3F]]
- [[zh/Glossary/regression|regression]]
