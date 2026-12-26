---
type: trick
date: 2026-07-13
tags: [react, three, frontend]
aliases: [R3F retry does not refetch, STL loader error stuck, suspend-react cached error, clear three.js loader cache]
---
# useLoader failures are cached forever

In [[R3F]] (React Three Fiber, which draws 3D scenes in React), `useLoader` is the hook that loads files such as 3D models. When a load fails, the failure stays in a cache forever, and every later call for the same file throws the old error again straight away. So a retry button that only resets the error screen never sends a new request.

The fix is to clear that file's cache entry first and reset the error boundary after it, in that order:

```tsx
useLoader.clear(STLLoader, url);   // clear this [loader, url] key first
setState({ hasError: false });     // only now does a re-render trigger an actual refetch
```

![Clearing the failed file's cache entry first is what lets the retry send a real request.](../Diagrams/useloader-failures-are-cached-forever.retry-cache.svg)

The cache comes from suspend-react, the library underneath `useLoader`. It lives at module level, and its key is the loader together with the URL.

## Related

- [[2026-07-13-stl-viewer-retry-button-does-nothing]]
