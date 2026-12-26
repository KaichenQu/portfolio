import NextLink from "next/link";
import { blogPath, sectionLabel, type BlogLocale } from "@/lib/blog-locale";
import { ART_KIND } from "@/lib/blog-art";
import { SECTIONS, type Note } from "@/lib/devlog";
import { noteTitle } from "@/components/blog/note-title";
import { FoldedYears, ShelfFolds } from "@/components/blog/folds";

const formatDate = (
  date: string,
  locale: BlogLocale,
  options: Intl.DateTimeFormatOptions,
) =>
  new Date(date).toLocaleDateString(locale === "zh-Hans" ? "zh-CN" : "en-US", {
    timeZone: "UTC",
    ...options,
  });

export const shortDate = (date: string, locale: BlogLocale) =>
  formatDate(date, locale, { month: "short", day: "numeric" });

export const monthName = (date: string, locale: BlogLocale) =>
  formatDate(date, locale, { month: "short" });

export function TagList({
  tags,
  locale = "en",
}: {
  tags: string[];
  locale?: BlogLocale;
}) {
  if (tags.length === 0) return null;
  return (
    <ul className="blog-tags">
      {tags.map((t) => (
        <li key={t}>
          <NextLink href={blogPath(locale, `/tags/${encodeURIComponent(t)}`)}>
            #{t}
          </NextLink>
        </li>
      ))}
    </ul>
  );
}

const ZH_KIND: Record<string, string> = {
  map: "地图",
  debug: "排错",
  design: "设计",
  technique: "技术",
  lesson: "教训",
  cheatsheet: "速查",
  term: "术语",
};

/** The short kind and the first tag that says something else. */
export function noteKind(note: Note, locale: BlogLocale) {
  const kind = ART_KIND[note.section];
  return {
    kind: locale === "zh-Hans" ? ZH_KIND[kind] : kind,
    tag: note.tags.find((t) => t !== kind),
  };
}

/** Newest-first dated notes as [year, [["2026-12", notes], …]]. */
export function byMonth(notes: Note[]) {
  const years = new Map<string, Map<string, Note[]>>();
  for (const note of notes) {
    const year = note.date!.slice(0, 4);
    const month = note.date!.slice(0, 7);
    const months = years.get(year) ?? new Map<string, Note[]>();
    years.set(year, months);
    months.set(month, [...(months.get(month) ?? []), note]);
  }
  return [...years].map(([year, months]) => [year, [...months]] as const);
}

type RowsProps = {
  notes: Note[];
  locale?: BlogLocale;
  /** The index's topic ids of a note, for the client's topic view to select by. */
  topicsOf?: (note: Note) => number[];
};

/** One row per note: the day, the title, then the kind and a tag. */
export function NoteRows({ notes, locale = "en", topicsOf }: RowsProps) {
  return (
    <ol className="index-rows">
      {notes.map((note) => {
        const { kind, tag } = noteKind(note, locale);
        return (
          <li
            key={note.slug}
            data-topics={topicsOf?.(note).join(" ") || undefined}
          >
            <NextLink
              href={blogPath(locale, `/${note.slug}`)}
              prefetch={false}
              data-row-link
            >
              {note.date && (
                <time dateTime={note.date}>{note.date.slice(8, 10)}</time>
              )}
              <span className="note-row-title">
                {noteTitle(note.title, locale)}
              </span>
              <span className="note-row-kind">
                <span>{kind}</span>
                {tag && <span>{tag}</span>}
              </span>
            </NextLink>
          </li>
        );
      })}
    </ol>
  );
}

/** Notes by year and month; with `fold`, as folds.tsx lays them out. */
export function Timeline({
  notes,
  locale = "en",
  topicsOf,
  fold = false,
  lead,
}: RowsProps & { fold?: boolean; lead?: Note }) {
  const rows = (items: Note[]) => (
    <NoteRows notes={items} locale={locale} topicsOf={topicsOf} />
  );
  const years = byMonth(notes).map(([year, months]) => ({
    year,
    months: months.map(([month, all]) => {
      // The lead is shown above, so its month counts it and hides its row; alone
      // in its month, it keeps the row rather than leave the fold empty.
      const extra = lead && all.length > 1 && all.includes(lead) ? 1 : 0;
      return {
        month,
        label: monthName(all[0].date!, locale),
        items: extra ? all.filter((note) => note !== lead) : all,
        extra,
        unlisted: extra ? lead : undefined,
      };
    }),
  }));
  if (fold) return <FoldedYears years={years} rows={rows} locale={locale} />;
  return years.map(({ year, months }) => (
    <section key={year} className="note-year">
      <h2>{year}</h2>
      {months.map(({ month, label, items }) => (
        <div key={month} id={`m-${month}`} className="note-group">
          <h3>{label}</h3>
          {rows(items)}
        </div>
      ))}
    </section>
  ));
}

/** Notes outside the timeline, one closed line per section. */
export function Shelves({
  notes,
  locale = "en",
  topicsOf,
  open,
}: RowsProps & { open?: boolean }) {
  const shelves = SECTIONS.map(([, section]) => ({
    shelf: section.replace(/ /g, "-"),
    label: sectionLabel(section, locale),
    items: notes.filter((note) => note.section === section),
  })).filter(({ items }) => items.length > 0);
  return (
    <ShelfFolds
      shelves={shelves}
      rows={(items) => (
        <NoteRows notes={items} locale={locale} topicsOf={topicsOf} />
      )}
      open={open}
    />
  );
}
