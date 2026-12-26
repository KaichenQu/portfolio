"use client";

import { useEffect } from "react";
import { wrapRedactedRuns } from "@/components/blog/mosaic";
import { zoomPage } from "@/lib/zoom-page";
import type { BlogLocale } from "@/lib/blog-locale";
import { useTheme } from "@/containers/theme-context";

let seq = 0;

/** The blog's colours and font, read from the page: Mermaid needs values, not CSS variables. */
function blogTheme(root: Element, dark: boolean) {
  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(`--blog-${name}`).trim();
  const [text, surface, border] = ["text", "surface", "border-strong"].map(token);
  // Label and node fills must be opaque, or the edges show through them.
  const solid = dark ? "#1b2231" : "#ffffff";
  return {
    fontFamily: style.fontFamily,
    fontSize: "15px",
    background: surface,
    textColor: text,
    lineColor: token("muted"),
    primaryColor: solid,
    primaryTextColor: text,
    primaryBorderColor: token("faint"),
    secondaryColor: token("accent-soft"),
    tertiaryColor: surface,
    tertiaryBorderColor: border,
    clusterBkg: surface,
    clusterBorder: border,
    edgeLabelBackground: solid,
    noteBkgColor: token("accent-soft"),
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
      "$1,color:#111827",
    );

/** The page's `@font-face` rules, with addresses that still work from a `blob:` page. */
const fontFaces = () =>
  Array.from(document.styleSheets)
    .flatMap((sheet) => {
      try {
        return Array.from(sheet.cssRules);
      } catch {
        return []; // A sheet from another origin keeps its rules to itself.
      }
    })
    .filter((rule) => rule.cssText.startsWith("@font-face"))
    .map((rule) =>
      rule.cssText.replace(
        /url\(["']?([^"')]+)["']?\)/g,
        (_, url) =>
          `url("${new URL(url, rule.parentStyleSheet?.href ?? location.href)}")`,
      ),
    )
    .join("");

/**
 * Lays a link over the drawn diagram, to a standalone page of it, and returns that page's URL.
 * Over it, not around it: a link's name would stand in for the diagram's own text.
 */
export function linkFullSize(
  el: HTMLElement,
  locale: BlogLocale,
  background: string,
) {
  const label = locale === "zh-Hans" ? "查看大图" : "Open diagram full size";
  // Mermaid sized each label for the site's font: bring it, and let a label run over its box.
  const style = `body{background:${background}}foreignObject{overflow:visible}${fontFaces()}`;
  const page = zoomPage(locale, label, el.querySelector("svg")!.outerHTML, style);
  const url = URL.createObjectURL(new Blob([page], { type: "text/html" }));
  const link = document.createElement("a");
  link.className = "figure-zoom";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.setAttribute("aria-label", label);
  el.append(link);
  return url;
}

/** Renders every `.mermaid` block inside `#note-body`; mounted only on pages that have one. */
export default function Mermaid({ locale = "en" }: { locale?: BlogLocale }) {
  const { theme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    const blocks = Array.from(
      document.querySelectorAll<HTMLElement>("#note-body .mermaid"),
    );
    import("mermaid").then(async ({ default: mermaid }) => {
      // Mermaid sizes boxes by measuring text, so the font has to be there first.
      await document.fonts?.ready;
      if (cancelled || !blocks.length) return;
      const themeVariables = blogTheme(
        blocks[0].closest(".blog-root")!,
        theme === "dark",
      );
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        fontFamily: themeVariables.fontFamily,
        themeVariables: { darkMode: theme === "dark", ...themeVariables },
        // Natural width: the CSS scales it to its card, and the full-size page shows it at this one.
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
          urls.push(
            linkFullSize(
              el,
              locale,
              theme === "dark" ? "#1b2231" : "#ffffff",
            ),
          );
          el.dataset.rendered = "true";
        } catch {
          // Leave the source visible when a diagram fails to parse.
          el.textContent = el.dataset.source;
        }
      }
    });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [theme, locale]);

  return null;
}
