import NextLink from "next/link";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import { ART_KIND } from "@/lib/blog-art";
import type { Note } from "@/lib/devlog";
import { noteTitle } from "@/components/blog/note-title";

const formatDate = (
  date: string,
  locale: BlogLocale,
  options: Intl.DateTimeFormatOptions,
) =>
  new Date(date).toLocaleDateString(locale === "zh-Hans" ? "zh-CN" : "en-US", {
    timeZone: "UTC",
    ...options,
  });

export function noteDate(date: string, locale: BlogLocale) {
  return formatDate(date, locale, {
    year: "numeric",
    month: locale === "zh-Hans" ? "long" : "short",
    day: "numeric",
  });
}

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

/** The topic ids of some notes, for the index's filter; absent where there is no filter. */
export function topicIds(
  notes: Note[],
  topicsOf?: (note: Note) => number[],
): string | undefined {
  return topicsOf && [...new Set(notes.flatMap(topicsOf))].join(" ");
}

type RowsProps = {
  notes: Note[];
  locale?: BlogLocale;
  topicsOf?: (note: Note) => number[];
};

/** One row per note: the day, the title, then the kind and a tag. */
export function NoteRows({ notes, locale = "en", topicsOf }: RowsProps) {
  return (
    <ol className="note-rows">
      {notes.map((note) => {
        const { kind, tag } = noteKind(note, locale);
        return (
          <li key={note.slug} data-topics={topicIds([note], topicsOf)}>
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

export function Timeline({ notes, locale = "en", topicsOf }: RowsProps) {
  return byMonth(notes).map(([year, months]) => (
    <section
      key={year}
      className="note-year"
      data-topics={topicIds(
        months.flatMap(([, group]) => group),
        topicsOf,
      )}
    >
      <h2>{year}</h2>
      {months.map(([month, group]) => (
        <div
          key={month}
          id={`m-${month}`}
          className="note-group"
          data-topics={topicIds(group, topicsOf)}
        >
          <h3>{monthName(group[0].date!, locale)}</h3>
          <NoteRows notes={group} locale={locale} topicsOf={topicsOf} />
        </div>
      ))}
    </section>
  ));
}
