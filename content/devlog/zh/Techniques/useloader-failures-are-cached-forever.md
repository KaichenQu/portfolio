---
type: trick
date: 2026-07-13
tags: [react, three, frontend]
aliases: [R3F 重试没反应, 模型加载失败清不掉, 错误被缓存住了, useLoader.clear]
---
# useLoader 会永久缓存加载失败

[[zh/Glossary/R3F|R3F]]（React Three Fiber，在 React 里画 3D 场景的库）用 `useLoader` 这个 hook 加载 3D 模型之类的文件。加载一旦失败，失败结果会永远留在缓存里，之后再加载同一个文件，马上又抛出原来那个错误。所以重试按钮如果只重置报错界面，就根本不会重新发请求。

解决办法是先清掉这个文件的缓存，再重置错误边界，也就是负责显示报错界面的那个组件，顺序不能反：

```tsx
useLoader.clear(STLLoader, url);   // clear this [loader, url] key first
setState({ hasError: false });     // only now does a re-render trigger an actual refetch
```

![先清掉加载失败那个文件的缓存，重试才会真的发出请求。](../Diagrams/useloader-failures-are-cached-forever.retry-cache.svg)

这个缓存来自 `useLoader` 底层用的 suspend-react 库。缓存放在模块级别，key 由加载器和 URL 组成。

## 相关

- [[zh/Cases/Debug/2026-07-13-stl-viewer-retry-button-does-nothing|2026-07-13-stl-viewer-retry-button-does-nothing]]
