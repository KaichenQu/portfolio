---
type: case-debug
date: 2026-07-13
tags: [debug, frontend, react, three]
aliases: [retry does not refetch, useLoader caches the error, suspend-react globalCache, error boundary comes straight back, 3D model reload broken]
status: solved
publish: true
---
# The STL viewer's retry button does nothing when you click it

A web demo has a 3D viewer for geometry files. When the backend is down the geometry can't load, and the viewer correctly shows an error card with a "Retry" button. But once the backend is running and the user clicks "Retry", the card blinks and comes straight back, and no new request goes out.

The library that loads the geometry keeps a failed result in its own cache forever, and the button only reset the state of the React component, which doesn't touch that cache. The fix is to clear the cached failure first and reset the component second. I never saw the bug in a browser, though. The session had no browser automation available, so the bug was deduced during code review by reading the library's source, and the fixed behaviour was verified the same way.

## Symptom

The bug came in with the error handling itself. The final review of the whole branch had found that the viewer had none. While something loads, React's Suspense shows a placeholder, but Suspense only catches the "still loading" signal and not a real error, so a failed load went all the way up to Next.js's default error page. The review marked this as important and asked for a fallback.

The first fix wrapped the 3D canvas in an error boundary, a React component that catches errors thrown below it and shows something else instead. Its card had the "Retry" button. Lint, the 11 tests and the build were all green, and then the re-review asked whether retry really recovers.

These steps show it:

1. Start the frontend and leave the backend off.
2. Open the geometry step. Loading fails and the error card appears.
3. Start the backend and click "Retry". The card flickers and returns, and the browser's Network panel shows no new geometry request.

## Cause

I read the source of the installed library instead of running a browser. The loading hook, `useLoader` from React Three Fiber, is built on a small library called suspend-react, which keeps its results in an array that lives outside every component. A successful result can expire from that array. A failed one never does, and the next request for the same file throws the stored error again at once:

```js
// suspend-react@0.1.3 index.js:59 — a failed result is written into the cache permanently, with no matching remove
.catch(error => entry.error = error)
// index.js:26 — a later lookup on the same key synchronously re-throws the cached error
if (Object.prototype.hasOwnProperty.call(entry, 'error')) throw entry.error;
```

So the click re-renders the model, the model asks for the same file, the cache throws the old error, and the boundary catches it and shows the card again. The fetch never happens a second time.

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

## Fix

The hook ships its own way to drop a cached entry, and the button now calls it before resetting the state:

```tsx
onClick={() => {
  // suspend-react caches failures forever; without clearing, useLoader re-throws the same error immediately
  useLoader.clear(STLLoader, this.props.url);
  this.setState({ hasError: false });
}}
```

To clear the right entry the boundary has to know the file's URL, which it didn't receive before, so the URL is now passed in. Changing the density changes the URL, and that case was checked too. The whole viewer is remounted then, and the boundary and the model get the URL from the same variable in the same render, so they can't disagree. Lint, tests and build ran green again.

The other option was to force a remount on every retry. I didn't take it, because that throws away the canvas and the camera state, and without clearing the cache the new viewer would still hit the old error.

## Lessons

When I build a way to recover from an error, I need to confirm that the work underneath really runs again. The first retry only reset what was on screen. For anything built on Suspense or a cache, I'll read in the source whether errors are cached and how they're cleared, and not assume it.

Green checks say nothing about a path no test covers. The first fix was committed with lint, tests and build all green, because no test covered the component and the type system knows nothing about what a cache does at run time.

To learn what a library really does, I'd read the source of the version that's installed. It's faster and more accurate than the docs, which rarely say how errors are cached.

## References

- Hook and cache: `useLoader` in `@react-three/fiber`, `globalCache` in suspend-react 0.1.3
- Clearing a cached load: `useLoader.clear(loader, input)`
- The fixed component: `StlErrorBoundary` in `components/viz/StlViewer.tsx`
- Commits: `67897d0` (first fix), `1082f76` (second fix)

## Related

- [[useloader-failures-are-cached-forever]]
- [[R3F]]
- [[regression]]
