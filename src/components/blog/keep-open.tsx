"use client";

import { useLayoutEffect } from "react";

/**
 * Keeps the reader's open months and shelves for Back, and opens the month a
 * `#` link names. Works on the `<details>` inside `[data-folds]`.
 */
export default function KeepOpen() {
  useLayoutEffect(() => {
    const root = document.querySelector("[data-folds]");
    if (!root) return;
    const key = `blog-open:${location.pathname}`;
    const folds = () => [...root.querySelectorAll("details")];
    const openTarget = (hash: string) => {
      const target = document.getElementById(hash.slice(1));
      if (target instanceof HTMLDetailsElement) target.open = true;
    };

    const saved = sessionStorage.getItem(key);
    if (saved) {
      const open = new Set<string>(JSON.parse(saved));
      for (const fold of folds()) fold.open = open.has(fold.id);
    }
    openTarget(location.hash);

    // `toggle` does not bubble, so both listen on the way down.
    const save = () =>
      sessionStorage.setItem(
        key,
        JSON.stringify(
          folds()
            .filter((fold) => fold.open)
            .map((fold) => fold.id),
        ),
      );
    // A native `#` jump leaves a history entry without Next's state, and Back to it
    // would keep the note on screen; a hash left in the URL would override the restored scroll.
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest('a[href^="#"]');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const hash = link.getAttribute("href")!;
      const target = document.getElementById(hash.slice(1));
      if (!target) return;
      event.preventDefault();
      openTarget(hash);
      const focus = target.querySelector("summary") ?? target;
      focus.focus({ preventScroll: true });
      target.scrollIntoView();
    };
    root.addEventListener("toggle", save, true);
    // The skip link is outside the root.
    document.addEventListener("click", click);
    return () => {
      root.removeEventListener("toggle", save, true);
      document.removeEventListener("click", click);
    };
  }, []);

  return null;
}
