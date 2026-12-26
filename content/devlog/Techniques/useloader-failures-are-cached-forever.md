---
type: trick
date: 2026-07-13
tags: [react, three, frontend]
aliases: [R3F retry does not refetch, STL loader error stuck, suspend-react cached error, clear three.js loader cache]
---
# useLoader failures are cached forever

[[R3F]]'s `useLoader` is built on suspend-react underneath. A load failure stays in the module-level cache forever, and subsequent calls with the same key synchronously re-throw the old error. So a "retry" has to clear the cache first and then reset the boundary state.

![Clearing the STLLoader cache entry first allows resetting the error boundary to issue a real refetch.](../Diagrams/useloader-failures-are-cached-forever.retry-cache.svg)

```tsx
useLoader.clear(STLLoader, url);   // clear this [loader, url] key first
setState({ hasError: false });     // only now does a re-render trigger an actual refetch
```

## Related

- [[2026-07-13-stl-viewer-retry-button-does-nothing]]
