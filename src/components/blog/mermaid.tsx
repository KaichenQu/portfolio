"use client";

import { useEffect } from "react";
import { wrapRedactedRuns } from "@/components/blog/mosaic";
import type { BlogLocale } from "@/lib/blog-locale";
import { useTheme } from "@/containers/theme-context";

let seq = 0;

/** The blog's colours and font, read from the page: Mermaid needs values, not CSS variables. */
function blogTheme(root: Element) {
  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(`--blog-${name}`).trim();
  const [text, surface, border] = ["text", "surface", "border-strong"].map(token);
  return {
    fontFamily: style.fontFamily,
    fontSize: "15px",
    background: surface,
    textColor: text,
    lineColor: token("muted"),
    primaryColor: token("bg"),
    primaryTextColor: text,
    primaryBorderColor: token("faint"),
    secondaryColor: token("sage-soft"),
    tertiaryColor: surface,
    tertiaryBorderColor: border,
    clusterBkg: surface,
    clusterBorder: border,
    edgeLabelBackground: surface,
    noteBkgColor: token("art-leaf"),
    noteTextColor: text,
    noteBorderColor: border,
    dropShadow: "none",
  };
}

/**
 * A class that sets its own pale fill keeps dark text in the dark theme too. A class called
 * `root` is renamed: Mermaid puts that name on its own wrapper, so its colours would reach
 * every node.
 */
export const readableClasses = (source: string) =>
  source
    .replace(/(^\s*(?:classDef|class\s+\S+)\s+|:::)root\b/gm, "$1rootNode")
    .replace(
      /^(\s*classDef (?!.*\bcolor:).*\bfill:.*?);?\s*$/gm,
      "$1,color:#141413",
    );

/** Renders every `.mermaid` block inside `#note-body`; mounted only on pages that have one. */
export default function Mermaid({ locale = "en" }: { locale?: BlogLocale }) {
  const { theme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    const blocks = Array.from(
      document.querySelectorAll<HTMLElement>("#note-body .mermaid"),
    );
    import("mermaid").then(async ({ default: mermaid }) => {
      // Mermaid sizes boxes by measuring text, so the font has to be there first.
      await document.fonts?.ready;
      if (cancelled || !blocks.length) return;
      const themeVariables = blogTheme(blocks[0].closest(".blog-root")!);
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        fontFamily: themeVariables.fontFamily,
        themeVariables: { darkMode: theme === "dark", ...themeVariables },
        // Natural width: a wide diagram scrolls inside its card instead of shrinking.
        flowchart: { useMaxWidth: false },
        sequence: { useMaxWidth: false },
        state: { useMaxWidth: false },
        class: { useMaxWidth: false },
        er: { useMaxWidth: false },
        gantt: { useMaxWidth: false },
      });
      for (const el of blocks) {
        el.dataset.source ??= el.textContent ?? "";
        try {
          const { svg } = await mermaid.render(
            `mermaid-${++seq}`,
            readableClasses(el.dataset.source),
          );
          if (cancelled) return;
          el.innerHTML = svg;
          wrapRedactedRuns(el, locale);
          el.dataset.rendered = "true";
          el.tabIndex = 0;
          el.setAttribute("role", "region");
          el.setAttribute("aria-label", locale === "zh-Hans" ? "图表" : "Diagram");
        } catch {
          // Leave the source visible when a diagram fails to parse.
          el.textContent = el.dataset.source;
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [theme, locale]);

  return null;
}
