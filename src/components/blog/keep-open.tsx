"use client";

import { useLayoutEffect } from "react";

const storageKey = () => `blog-open:${location.pathname}`;

/** The folds the reader has toggled on this page, by id. */
const toggled = (): Record<string, boolean> =>
  JSON.parse(sessionStorage.getItem(storageKey()) ?? "{}");

export function restoreFolds(root: Element) {
  const open = toggled();
  for (const fold of root.querySelectorAll("details"))
    if (fold.id in open) fold.open = open[fold.id];
}

/**
 * Keeps the reader's open months and shelves for Back, and opens the month a
 * `#` link names. Works on the `<details>` inside `[data-folds]`.
 */
export default function KeepOpen() {
  useLayoutEffect(() => {
    const root = document.querySelector("[data-folds]");
    if (!root) return;
    // A topic's view has its own copy of the month, under its own id.
    const find = (hash: string) => {
      const id = hash.slice(1);
      const topic = root.getAttribute("data-topic");
      return (
        document.getElementById(`t${topic}-${id}`) ??
        document.getElementById(id)
      );
    };
    // With the year around it.
    const openFolds = (target: Element | null) => {
      for (let el = target; el; el = el.parentElement)
        if (el instanceof HTMLDetailsElement) el.open = true;
    };

    restoreFolds(root);
    openFolds(find(location.hash));

    // `toggle` does not bubble, so it is heard on the way down.
    const save = (event: Event) => {
      const fold = event.target as HTMLDetailsElement;
      sessionStorage.setItem(
        storageKey(),
        JSON.stringify({ ...toggled(), [fold.id]: fold.open }),
      );
    };
    // A native `#` jump leaves a history entry without Next's state, and Back to it
    // would keep the note on screen; a hash left in the URL would override the restored scroll.
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest('a[href^="#"]');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const target = find(link.getAttribute("href")!);
      if (!target) return;
      event.preventDefault();
      openFolds(target);
      // Only a fold hands focus to its line; any other target, the skip link's
      // included, takes it itself.
      const focus =
        target instanceof HTMLDetailsElement
          ? target.querySelector("summary")!
          : (target as HTMLElement);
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
