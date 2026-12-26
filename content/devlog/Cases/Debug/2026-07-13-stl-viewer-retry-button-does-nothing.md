---
type: case-debug
date: 2026-07-13
tags: [debug, frontend, react, three]
aliases: [retry does not refetch, useLoader caches the error, suspend-react globalCache, error boundary comes straight back, 3D model reload broken]
status: solved
publish: true
---
# The STL viewer's retry button does nothing when you click it

## Symptom

A bug got introduced while error handling was being added to demo-v0.2's Three.js STL viewer. With the backend down, geometry loading fails and the error boundary correctly falls back to an error card. But once the user starts the backend and clicks "Retry", the card just blinks and comes straight back, and no new request is ever issued.

The cause is that a dependency keeps the failed load cached, and resetting component state doesn't touch that cache, so the fix is to clear it on retry before resetting. I never saw the bug in a browser, though. The session had no browser automation available, so it was deduced during code review by reading the dependency's source, and the fixed behaviour was verified the same way.

## Reproduction

1. Frontend on 3000, backend on 8000 not started.
2. Enter the geometry viewing step; `useLoader(STLLoader, url)` fails and the error card appears.
3. Start the backend, click "Retry", and the card flickers and returns, and the Network panel shows no new geometry request.

## Investigation timeline

1. The final whole-branch review found that `StlViewer` had no error handling at all. `useLoader` throws a real error inside `<Suspense>`, but Suspense only catches promises and there was no error boundary anywhere in the tree, so the failure escalated to Next.js's default error page. The review filed it as Important and required a fallback.

2. The first fix, commit `67897d0`, was a class component `StlErrorBoundary` wrapping `<Canvas>`. Its fallback card had a "Retry" button whose onClick did nothing but `this.setState({ hasError: false })`, and `pnpm lint`, `pnpm test` (11 tests), and `pnpm build` were all green.

3. The re-review questioned whether retry actually recovers. I didn't run a browser and read the source of the installed dependency instead. `@react-three/fiber`'s `useLoader` is built on suspend-react, whose cache is a module-level array, `globalCache`. Two lines matter:

   ```js
   // suspend-react@0.1.3 index.js:59 — a failed result is written into the cache permanently, with no matching remove
   .catch(error => entry.error = error)
   // index.js:26 — a later lookup on the same key synchronously re-throws the cached error
   if (Object.prototype.hasOwnProperty.call(entry, 'error')) throw entry.error;
   ```

   The success path has a lifespan-based eviction mechanism, but the error path has no eviction at all. So after the click, `setState` re-renders, `Model` calls `useLoader(STLLoader, url)` again with the same `[STLLoader, url]` key, the cache hits and synchronously re-throws the old error, and the boundary's `getDerivedStateFromError` fires right away. The retry button reset React state and nothing else, so the fetch never happened again.

   ```mermaid
   flowchart TB
     A["Click Retry"] --> B["setState hasError=false"]
     B --> C["Re-render Model"]
     C --> D["useLoader(STLLoader, url)"]
     D --> E{"globalCache hit?"}
     E -->|"entry.error still present"| F["Synchronously throw old error"]
     F --> G["Boundary catches again<br/>error card reappears"]
     E -->|"entry removed by clear"| H["Load starts over"]
     classDef bad fill:#7f1d1d,color:#fff
     class F bad
   ```

4. Next I looked for a way to recover, and `useLoader` ships one, `useLoader.clear(loader, input)`. It builds the same `[STLLoader, url]` key internally and calls `entry.remove()` on the matching entry. To call it the boundary needs the `url`, and the original implementation only accepted `children`, so `url` had to be passed in as an explicit prop.

5. After the second fix, commit `1082f76`, three things were checked. The first was the ordering of clear and setState, and clear runs first, synchronously, inside the click handler. The second was the case where changing density changes the url. There the outer `<StlViewer key={url}>` remounts the whole tree, and the boundary's `url` prop and `Model`'s `url` come from the same variable in the same render, so the boundary can't hold a stale url while `Model` loads a new one. The third was lint / test / build, which re-ran green.

## Root cause

suspend-react caches a failed promise result permanently, because once `entry.error` is written there's no eviction path, and every later call on the same key synchronously re-throws that cached error. Resetting a React component's state doesn't invalidate that module-level cache, so the "Retry" button only makes the boundary catch the same old error again right away.

## Fix

`StlErrorBoundary`, starting at `components/viz/StlViewer.tsx:18`, gained a `url: string` prop, and the retry onClick at `components/viz/StlViewer.tsx:34` now clears the cache before resetting state:

```tsx
onClick={() => {
  // suspend-react caches failures forever; without clearing, useLoader re-throws the same error immediately
  useLoader.clear(STLLoader, this.props.url);
  this.setState({ hasError: false });
}}
```

I didn't go with the "change the key to force a remount" variant, because that throws away Canvas and camera state as well, and without clearing the cache a new instance on the same key still hits the old error.

## Lessons

The first retry only reset UI state. Next time I build error-recovery UI I'll confirm that the underlying side effect really runs again. For any data source built on Suspense or a cache, like useLoader and the various suspense query libraries, I need to read out of the source whether errors are cached and how they're invalidated, and I can't assume it.

Green lint / test / build can't see this kind of bug at all, since no test covered the component and the type system knows nothing about runtime cache behaviour. The first fix was committed with all three green.

To learn what a library really does, I'd read the source of the version actually installed in `node_modules`. It's faster and more accurate than the docs, which rarely say how errors are cached. The one-line version is in [[useloader-failures-are-cached-forever]].

## Related

- [[useloader-failures-are-cached-forever]]
- [[R3F]]
- [[regression]]
