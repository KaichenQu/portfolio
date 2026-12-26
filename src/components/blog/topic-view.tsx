"use client";

import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import type { BlogLocale } from "@/lib/blog-locale";
import { FoldedYears, ShelfFolds, type Month, type Shelf } from "./folds";
import { restoreFolds } from "./keep-open";

type Row = { href: string; html: string };
type View = {
  id: number;
  years: { year: string; months: Month<Row>[] }[];
  shelves: Shelf<Row>[];
};

/** A topic's months and shelves, read from the rows the All view already holds. */
function read(all: Element, id: number): View {
  const folds = (name: "month" | "shelf") =>
    [...all.querySelectorAll<HTMLElement>(`[data-${name}]`)].flatMap((fold) => {
      const matches = [
        ...fold.querySelectorAll(`li[data-topics~="${id}"] > a`),
      ];
      // The hidden row is the lead's: listed only if the topic has no other here.
      const listed = matches.filter((a) => !a.closest("[hidden]"));
      const items = (listed.length ? listed : matches).map((a) => ({
        href: a.getAttribute("href")!,
        html: a.innerHTML,
      }));
      const extra = matches.length - items.length;
      const key = fold.dataset[name]!;
      const label = fold.querySelector("summary > :first-child")!.textContent!;
      return items.length ? [{ key, label, items, extra }] : [];
    });
  const years = new Map<string, Month<Row>[]>();
  for (const { key, label, items, extra } of folds("month")) {
    const year = key.slice(0, 4);
    years.set(year, [
      ...(years.get(year) ?? []),
      { month: key, label, items, extra },
    ]);
  }
  return {
    id,
    years: [...years].map(([year, months]) => ({ year, months })),
    shelves: folds("shelf").map(({ key, label, items }) => ({
      shelf: key,
      label,
      items,
    })),
  };
}

const rows = (items: Row[]) => (
  <ol className="index-rows">
    {items.map(({ href, html }) => (
      <li key={href}>
        <NextLink
          href={href}
          prefetch={false}
          data-row-link
          // The server's own row, copied.
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </li>
    ))}
  </ol>
);

/** Replaces the All view while `?topic=` names a topic. */
export default function TopicView({
  topics,
  locale,
}: {
  topics: { id: number; slug: string }[];
  locale: BlogLocale;
}) {
  const slug = useSearchParams()?.get("topic");
  const id = topics.find((topic) => topic.slug === slug)?.id;
  const [view, setView] = useState<View>();
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const all = document.querySelector('[data-view="all"]');
    setView(id && all ? read(all, id) : undefined);
  }, [id]);

  useLayoutEffect(() => {
    if (box.current) restoreFolds(box.current);
  }, [view]);

  if (!view || view.id !== id) return null;
  const idPrefix = `t${view.id}-`;
  return (
    <div key={view.id} ref={box} data-view="topic">
      <FoldedYears
        years={view.years}
        rows={rows}
        locale={locale}
        idPrefix={idPrefix}
      />
      <ShelfFolds shelves={view.shelves} rows={rows} idPrefix={idPrefix} />
    </div>
  );
}
