import NextLink from "next/link";
import { blogPath, sectionLabel, type BlogLocale } from "@/lib/blog-locale";
import { ART_KIND } from "@/lib/blog-art";
import { SECTIONS, type Note } from "@/lib/devlog";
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
};

/** One row per note: the day, the title, then the kind and a tag. */
export function NoteRows({ notes, locale = "en" }: RowsProps) {
  return (
    <ol className="index-rows">
      {notes.map((note) => {
        const { kind, tag } = noteKind(note, locale);
        return (
          <li key={note.slug}>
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

/** A month or a shelf as one line, its count beside the name, opening in place. */
function Fold({
  id,
  label,
  count,
  open,
  heading: Heading,
  className,
  children,
}: {
  id: string;
  label: string;
  count: number;
  open?: boolean;
  heading: "h2" | "h3";
  className: string;
  children: React.ReactNode;
}) {
  return (
    // The reader's choice is restored before React sees the element again.
    <details
      id={id}
      className={`note-fold ${className}`}
      open={open}
      suppressHydrationWarning
    >
      <summary>
        <Heading>{label}</Heading> <span>{count}</span>
      </summary>
      {children}
    </details>
  );
}

/** Rows the newest month shows before its own toggle. */
const MONTH_ROWS = 12;

/**
 * Notes by year and month. With `fold`, only the newest month is open, and shows
 * at most MONTH_ROWS. `idPrefix` keeps ids apart between the topic views.
 */
export function Timeline({
  notes,
  locale = "en",
  fold = false,
  idPrefix = "",
}: RowsProps & { fold?: boolean; idPrefix?: string }) {
  return byMonth(notes).map(([year, months], y) => (
    <section key={year} className="note-year">
      <h2>{year}</h2>
      {months.map(([month, group], m) => {
        const id = `${idPrefix}m-${month}`;
        const name = monthName(group[0].date!, locale);
        if (!fold)
          return (
            <div key={month} id={id} className="note-group">
              <h3>{name}</h3>
              <NoteRows notes={group} locale={locale} />
            </div>
          );
        const newest = y === 0 && m === 0;
        const shown = newest ? group.slice(0, MONTH_ROWS) : group;
        const more = group.slice(shown.length);
        return (
          <Fold
            key={month}
            id={id}
            label={name}
            count={group.length}
            open={newest}
            heading="h3"
            className="note-month"
          >
            <NoteRows notes={shown} locale={locale} />
            {more.length > 0 && (
              <details
                id={`${id}-more`}
                className="note-more"
                suppressHydrationWarning
              >
                <summary>
                  {locale === "zh-Hans"
                    ? `另 ${more.length} 篇`
                    : `${more.length} more`}
                </summary>
                <NoteRows notes={more} locale={locale} />
              </details>
            )}
          </Fold>
        );
      })}
    </section>
  ));
}

/** Notes outside the timeline, one closed line per section. */
export function Shelves({
  notes,
  locale = "en",
  open,
  idPrefix = "",
}: RowsProps & { open?: boolean; idPrefix?: string }) {
  return SECTIONS.map(([, section]) => {
    const group = notes.filter((note) => note.section === section);
    if (!group.length) return null;
    return (
      <Fold
        key={section}
        id={`${idPrefix}shelf-${section.replace(/ /g, "-")}`}
        label={sectionLabel(section, locale)}
        count={group.length}
        open={open}
        heading="h2"
        className="note-shelf"
      >
        <NoteRows notes={group} locale={locale} />
      </Fold>
    );
  });
}
