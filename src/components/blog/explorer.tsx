"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
  const noMatches = zh ? "没有匹配的笔记。" : "No matching notes.";
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<IndexedNote[]>();
  const fetching = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);

  function load() {
    if (fetching.current) return;
    fetching.current = true;
    fetch(blogPath(locale, "/search-index.json"))
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then(setNotes)
      // The next keystroke retries.
      .catch(() => (fetching.current = false));
  }

  // `?q=` comes from the top bar's Search link, or from Back after opening a result.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("q");
    if (q === null) return;
    setQuery(q);
    input.current?.focus({ preventScroll: true });
  }, []);

  /** The query lives in the URL too, so Back brings the results back. */
  function writeUrl(value: string) {
    clearTimeout(pending.current);
    const url = new URL(location.href);
    if (value) url.searchParams.set("q", value);
    else url.searchParams.delete("q");
    if (url.href !== location.href) history.replaceState(null, "", url);
  }

  // Once typing pauses: Safari throws on a replaceState per keystroke.
  function type(value: string) {
    setQuery(value);
    // An emptied field is written at once: a late write would cancel the next navigation.
    if (!value) return writeUrl("");
    clearTimeout(pending.current);
    pending.current = setTimeout(() => writeUrl(value), 300);
  }

  function clear() {
    setQuery("");
    writeUrl("");
  }

  useEffect(() => () => clearTimeout(pending.current), []);

  // Capture: before a link navigates.
  useEffect(() => {
    if (!query) return;
    function onClick(event: MouseEvent) {
      const link = (event.target as Element).closest("a");
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
      // The Blog link, a topic or a month shows the list again; any other link keeps the query for Back.
      if (
        link.getAttribute("href") === blogPath(locale) ||
        link.closest(".index-rail")
      )
        flushSync(clear);
      else writeUrl(query);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  });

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
    // An input method takes the arrows and Escape while composing; 229 is Safari's last one.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      clear();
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
              type(event.target.value);
              load();
            }}
          />
          <Search aria-hidden />
        </form>
        {rail}
      </aside>
      <div id="index-notes" className="index-main" tabIndex={-1}>
        {/* Always mounted, so a screen reader hears it change. */}
        <p role="status" className="sr-only">
          {q && notes
            ? results.length
              ? zh
                ? `${results.length} 条结果`
                : `${results.length} ${results.length === 1 ? "result" : "results"}`
              : noMatches
            : ""}
        </p>
        {q && notes && results.length === 0 && (
          <p className="index-note" aria-hidden>
            {noMatches}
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
