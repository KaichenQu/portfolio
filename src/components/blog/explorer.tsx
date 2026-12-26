"use client";

import { useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import { Search } from "lucide-react";
import { blogPath, sectionLabel, type BlogLocale } from "@/lib/blog-locale";
import { mosaic } from "@/components/blog/mosaic";
import { searchNotes } from "@/lib/blog-search";
import type { IndexedNote } from "@/lib/blog-search-index";

/**
 * The index's two columns: the search field over `rail`, and `children`, which ranked
 * results replace while there is a query. The notes are fetched on first focus.
 */
export default function NoteSearch({
  locale = "en",
  rail,
  children,
}: {
  locale?: BlogLocale;
  rail?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const zh = locale === "zh-Hans";
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<IndexedNote[]>();
  const fetching = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);

  function load() {
    if (fetching.current) return;
    fetching.current = true;
    fetch(blogPath(locale, "/search-index.json"))
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then(setNotes)
      // The next keystroke retries.
      .catch(() => (fetching.current = false));
  }

  // `?q=` comes from the top bar's Search link on the other pages.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("q");
    if (q === null) return;
    setQuery(q);
    input.current?.focus();
  }, []);

  const q = query.trim();
  const bySlug = new Map(notes?.map((n) => [n.slug, n]));
  const results =
    q && notes
      ? searchNotes(
          notes,
          q,
          Object.fromEntries(notes.map((n) => [n.slug, n.body])),
        )
      : [];
  const links = () => [...(list.current?.querySelectorAll("a") ?? [])];

  /** Arrows walk from the field through the results; Escape clears from either. */
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      setQuery("");
      input.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const all = [input.current!, ...links()];
    const at = all.indexOf(document.activeElement as HTMLAnchorElement);
    const next = all[at + (event.key === "ArrowDown" ? 1 : -1)];
    if (at < 0 || !next) return;
    event.preventDefault();
    next.focus();
  }

  return (
    <>
      <aside className="index-rail">
        <form
          role="search"
          className="index-search"
          data-search
          onSubmit={(event) => {
            event.preventDefault();
            links()[0]?.click();
          }}
          onKeyDown={onKeyDown}
        >
          <input
            ref={input}
            type="search"
            aria-label={zh ? "搜索笔记" : "Search notes"}
            placeholder={zh ? "搜索" : "Search"}
            autoComplete="off"
            value={query}
            onFocus={load}
            onChange={(event) => {
              setQuery(event.target.value);
              load();
            }}
          />
          <Search aria-hidden />
        </form>
        {rail}
      </aside>
      <div className="index-main">
        {q && notes && results.length === 0 && (
          <p className="index-note" role="status">
            {zh ? "没有匹配的笔记。" : "No matching notes."}
          </p>
        )}
        {results.length > 0 && (
          <ol ref={list} className="index-results" onKeyDown={onKeyDown}>
            {results.map(({ slug, snippet }) => {
              const note = bySlug.get(slug)!;
              return (
                <li key={slug}>
                  <NextLink
                    href={blogPath(locale, `/${slug}`)}
                    prefetch={false}
                  >
                    <small>
                      {note.date && <time>{note.date}</time>}
                      <span>{sectionLabel(note.section, locale)}</span>
                    </small>
                    <b>{mosaic(note.title, locale)}</b>
                    {snippet && <p>{mosaic(snippet, locale)}</p>}
                  </NextLink>
                </li>
              );
            })}
          </ol>
        )}
        {/* Stays until there are results to put in its place. */}
        <div hidden={q !== "" && notes !== undefined}>{children}</div>
      </div>
    </>
  );
}
