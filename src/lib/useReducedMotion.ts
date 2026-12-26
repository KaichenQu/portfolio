import { useSyncExternalStore } from "react";

const query = () => window.matchMedia("(prefers-reduced-motion: reduce)");

function subscribe(onChange: () => void) {
  const media = query();
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** Follows the setting while the page is open; framer-motion's hook of this name reads it once. */
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => query().matches,
    () => false,
  );
}
