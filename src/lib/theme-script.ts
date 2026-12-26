/** Runs in <head>, before the first paint: React would only apply the theme after hydration.
    It writes nothing, so a first visit keeps following the system until the visitor picks. */
export const THEME_SCRIPT = `(() => {
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch {}
  const dark = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
})()`;
