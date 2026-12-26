"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { syncTopicFilter } from "./topic-filter";

export default function BlogIndexInteractions() {
  const search = useSearchParams()?.toString() ?? "";

  useLayoutEffect(() => {
    syncTopicFilter(document.querySelector("[data-blog-index]"), search);
  }, [search]);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-blog-index]");
    if (!root) return;

    function keyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, select, textarea"))
      )
        return;
      if (event.key === "/") {
        const field = root!.querySelector<HTMLInputElement>(
          "[data-search] input",
        );
        if (!field) return;
        event.preventDefault();
        field.focus();
        return;
      }
      if (event.shiftKey) return;
      if (event.key !== "j" && event.key !== "k") return;
      if (
        target !== document.body &&
        !(target instanceof Node && root!.contains(target))
      )
        return;
      // Rows a topic or a query hides have no box; a closed month may still report one.
      const visibleRows = [
        ...root!.querySelectorAll<HTMLAnchorElement>("[data-row-link]"),
      ].filter(
        (row) =>
          !row.closest("details:not([open])") && row.getClientRects().length,
      );
      const position = visibleRows.indexOf(
        document.activeElement as HTMLAnchorElement,
      );
      const delta = event.key === "j" ? 1 : -1;
      let next = position + delta;
      // From a fold line or a chip: the nearest row on that side of it.
      if (position < 0 && target !== document.body) {
        const after = visibleRows.findIndex(
          (row) =>
            (target as Node).compareDocumentPosition(row) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        );
        const split = after < 0 ? visibleRows.length : after;
        next = delta > 0 ? split : split - 1;
      } else if (position < 0 && delta < 0) next = visibleRows.length - 1;
      if (!visibleRows[next]) return;
      event.preventDefault();
      visibleRows[next].focus({ preventScroll: true });
      visibleRows[next].scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    }

    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, []);

  return null;
}
