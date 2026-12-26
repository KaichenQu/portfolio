"use client";

import { useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { ChevronRight, Search } from "lucide-react";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import { mosaic } from "@/components/blog/mosaic";
import { searchNotes, type SearchDoc } from "@/lib/blog-search";

export type ExplorerGroup = {
  section: string;
  notes: SearchDoc[];
};

/** Every note behind one top-bar button: by section, or ranked by the search box. */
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
  // Body text by slug, fetched once the reader starts typing.
  const [bodies, setBodies] = useState<Record<string, string>>();
  const fetching = useRef(false);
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

  function loadBodies() {
    if (fetching.current) return;
    fetching.current = true;
    fetch(blogPath(locale, "/search-index.json"))
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then(setBodies)
      // Titles, aliases and tags still match; the next keystroke retries.
      .catch(() => (fetching.current = false));
  }

  const q = query.trim();
  const notes = new Map(
    groups.flatMap((g) =>
      g.notes.map((n) => [n.slug, { ...n, section: g.section }] as const),
    ),
  );
  const results = q ? searchNotes([...notes.values()], q, bodies) : [];
  const link = (slug: string) => ({
    href: blogPath(locale, `/${slug}`),
    "aria-current": slug === current ? ("page" as const) : undefined,
    onClick: () => setPanelOpen(false),
  });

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
          <span className="sr-only">{zh ? "搜索笔记" : "Search notes"}</span>
          <Search aria-hidden />
          <input
            ref={input}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value.trim()) loadBodies();
            }}
            placeholder={zh ? "搜索" : "Search"}
          />
        </label>

        {q && results.length === 0 && (
          <p className="mt-4 px-1">
            {zh ? "没有匹配的笔记。" : "No matching notes."}
          </p>
        )}

        {q ? (
          <ol className="blog-explorer-results mt-3">
            {results.map(({ slug, snippet }) => {
              const note = notes.get(slug)!;
              return (
                <li key={slug}>
                  <NextLink {...link(slug)}>
                    <span>{mosaic(note.title, locale)}</span>
                    <small>{note.section}</small>
                    {snippet && <small>{mosaic(snippet, locale)}</small>}
                  </NextLink>
                </li>
              );
            })}
          </ol>
        ) : (
          <ul className="mt-3">
            {groups.map((g) => {
              const expanded =
                open[g.section] ?? g.notes.some((n) => n.slug === current);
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
                          <NextLink {...link(n.slug)}>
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
        )}
      </div>
    </nav>
  );
}
