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
  // The lead has no row in its month; it still counts there.
  const lead = all.parentElement!.querySelector(
    `.index-lead[data-topics~="${id}"]`,
  );
  const leadHref = lead?.getAttribute("href");
  const leadMonth = lead?.querySelector("time")?.dateTime.slice(0, 7);
  const folds = (name: "month" | "shelf") =>
    [...all.querySelectorAll<HTMLElement>(`[data-${name}]`)].flatMap((fold) => {
      const items = [
        ...fold.querySelectorAll(`li[data-topics~="${id}"] > a`),
      ].map((a) => ({ href: a.getAttribute("href")!, html: a.innerHTML }));
      const label = fold.querySelector("summary > :first-child")!.textContent!;
      const key = fold.dataset[name]!;
      const extra =
        key === leadMonth && !fold.querySelector(`a[href="${leadHref}"]`)
          ? 1
          : 0;
      return items.length + extra ? [{ key, label, items, extra }] : [];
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
