import { Calendar, Clock } from "lucide-react";
import NextLink from "next/link";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import type { Note } from "@/lib/devlog";
import { SECTION_ICON } from "@/lib/note-icons";
import { mosaic } from "./mosaic";
import { ICONS } from "./note-icons";
import { noteDate, StatusBadge } from "./note-list";
import { noteTitle } from "./note-title";
import { NoteTile, PostArt } from "./post-art";

const KIND = {
  "Debug cases": { en: "Debug", "zh-Hans": "排错" },
  "Design cases": { en: "Design", "zh-Hans": "设计" },
};

export type Case = Note & { section: keyof typeof KIND };

export const isCase = (note: Note): note is Case => note.section in KIND;

/** One list, newest first. blog-index.css lays the first case out wide, the next nine as cards and the rest as
    rows; only a row shows its tile. */
export default function CaseList({
  cases,
  noteTopics,
  locale,
}: {
  cases: Case[];
  noteTopics: Map<string, number[]>;
  locale: BlogLocale;
}) {
  return (
    <ol className="case-list">
      {cases.map((note) => {
        const KindIcon = ICONS[SECTION_ICON[note.section]];
        return (
          <li
            key={note.slug}
            data-topics={noteTopics.get(note.slug)?.join(" ") ?? ""}
          >
            <NextLink
              href={blogPath(locale, `/${note.slug}`)}
              className="case-link"
              data-case-link
              aria-labelledby={`case-${note.slug}`}
            >
              <NoteTile note={note} />
              <PostArt note={note} className="case-art" />
              <div className="case-bar">
                <span>
                  <KindIcon aria-hidden />
                  {KIND[note.section][locale]}
                </span>
                {note.date && (
                  <span>
                    <Calendar aria-hidden />
                    <time dateTime={note.date}>
                      {noteDate(note.date, locale)}
                    </time>
                  </span>
                )}
              </div>
              <div className="case-body">
                <h3 id={`case-${note.slug}`}>
                  {noteTitle(note.title, locale)}
                </h3>
                {note.summary && <p>{mosaic(note.summary, locale)}</p>}
                <div className="blog-meta">
                  <StatusBadge status={note.status} locale={locale} />
                  <span>
                    <Clock aria-hidden />
                    {locale === "zh-Hans"
                      ? `${note.readingMinutes} 分钟`
                      : `${note.readingMinutes} min`}
                  </span>
                </div>
              </div>
            </NextLink>
          </li>
        );
      })}
    </ol>
  );
}
