"use client";

import { useEffect, useState } from "react";
import type { BlogLocale } from "@/lib/blog-locale";

/** Works the copy buttons renderNote puts on code blocks, and says whether one has copied. */
export default function CodeCopy({ locale }: { locale: BlogLocale }) {
  const [result, setResult] = useState<{ button: Element; ok: boolean }>();

  useEffect(() => {
    const body = document.getElementById("note-body")!;
    const copy = async (e: MouseEvent) => {
      const button = (e.target as Element).closest(".code-copy");
      if (!button) return;
      const code = button.closest(".code-block")!.querySelector("pre")!;
      try {
        await navigator.clipboard.writeText(code.textContent!.trimEnd());
        setResult({ button, ok: true });
      } catch {
        // Refused, or absent on plain http: leave the code selected for a manual copy.
        getSelection()?.selectAllChildren(code);
        setResult({ button, ok: false });
      }
    };
    body.addEventListener("click", copy);
    return () => body.removeEventListener("click", copy);
  }, []);

  useEffect(() => {
    if (!result) return;
    const { button, ok } = result;
    button.toggleAttribute("data-copied", ok);
    const timer = setTimeout(() => setResult(undefined), 1500);
    return () => {
      clearTimeout(timer);
      button.removeAttribute("data-copied");
    };
  }, [result]);

  const [copied, failed] =
    locale === "zh-Hans" ? ["已复制", "复制失败"] : ["Copied", "Copy failed"];

  return (
    <span role="status" className="sr-only">
      {result && (result.ok ? copied : failed)}
    </span>
  );
}
