"use client";

import { useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { ChevronRight, Search } from "lucide-react";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import { mosaic } from "@/components/blog/mosaic";

export type ExplorerGroup = {
  section: string;
  notes: { slug: string; title: string; tags: string[] }[];
};

/** Every note behind one top-bar button: a title and tag filter over the sections. */
export default function Explorer({
  groups,
  locale = "en",
}: {
  groups: ExplorerGroup[];
  locale?: BlogLocale;
}) {
  const pathname = usePathname() ?? "";
  const prefix = blogPath(locale, "/");
  const current = pathname.startsWith(prefix)
    ? pathname.slice(prefix.length)
    : "";
  const zh = locale === "zh-Hans";
  const [query, setQuery] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  // Sections the reader toggled; untouched ones open only when they hold the current note.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const nav = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!panelOpen) return;
    input.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setPanelOpen(false);
      toggle.current?.focus({ preventScroll: true });
    }
    function onPointerDown(event: PointerEvent) {
      if (!nav.current?.contains(event.target as Node)) setPanelOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [panelOpen]);

  const q = query.trim().toLowerCase();
  const filtered = groups
    .map((g) => ({
      ...g,
      notes: q
        ? g.notes.filter(
            (n) =>
              n.title.toLowerCase().includes(q) ||
              n.tags.some((t) => t.toLowerCase().includes(q)),
          )
        : g.notes,
    }))
    .filter((g) => !q || g.notes.length > 0);

  return (
    <nav
      ref={nav}
      aria-label={zh ? "工程笔记" : "DevLog notes"}
      data-explorer
      onBlur={(event) => {
        // No relatedTarget: the window lost focus, or a click that onPointerDown handles.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) setPanelOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="blog-icon-button md:px-3"
        aria-expanded={panelOpen}
        aria-controls="explorer-panel"
        onClick={() => setPanelOpen((o) => !o)}
      >
        <Search aria-hidden />
        <span className="sr-only md:not-sr-only">
          {zh ? "浏览笔记" : "Browse notes"}
        </span>
      </button>

      <div
        id="explorer-panel"
        className={clsx("blog-explorer-panel", !panelOpen && "hidden")}
      >
        <label className="relative block">
          <span className="sr-only">
            {zh ? "按标题或标签筛选笔记" : "Filter notes by title or tag"}
          </span>
          <Search aria-hidden />
          <input
            ref={input}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={zh ? "按标题或标签筛选" : "Filter by title or tag"}
          />
        </label>

        {filtered.length === 0 && (
          <p className="mt-4 px-1">
            {zh ? "没有匹配的笔记。" : "No matching notes."}
          </p>
        )}

        <ul className="mt-3">
          {filtered.map((g) => {
            const expanded =
              !!q ||
              (open[g.section] ?? g.notes.some((n) => n.slug === current));
            const id = `explorer-${g.section.replace(/\s+/g, "-").toLowerCase()}`;
            return (
              <li key={g.section}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={id}
                  onClick={() =>
                    setOpen((s) => ({ ...s, [g.section]: !expanded }))
                  }
                >
                  <ChevronRight
                    aria-hidden
                    className={clsx(
                      "transition-transform",
                      expanded && "rotate-90",
                    )}
                  />
                  <span>{g.section}</span>
                  <span className="tabular-nums">{g.notes.length}</span>
                </button>
                {expanded && (
                  <ul id={id} className="mb-2">
                    {g.notes.map((n) => (
                      <li key={n.slug}>
                        <NextLink
                          href={blogPath(locale, `/${n.slug}`)}
                          aria-current={n.slug === current ? "page" : undefined}
                          onClick={() => setPanelOpen(false)}
                        >
                          {mosaic(n.title, locale)}
                        </NextLink>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
