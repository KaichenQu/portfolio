import { Calendar, Clock } from "lucide-react";
import NextLink from "next/link";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import type { Note } from "@/lib/devlog";
import { SECTION_ICON } from "@/lib/note-icons";
import { mosaic } from "./mosaic";
import { ICONS } from "./note-icons";
import { noteDate, StatusBadge } from "./note-list";
import { PostArt } from "./post-art";

const KIND = {
  "Debug cases": { en: "Debug", "zh-Hans": "排错" },
  "Design cases": { en: "Design", "zh-Hans": "设计" },
};

export type Case = Note & { section: keyof typeof KIND };

export const isCase = (note: Note): note is Case => note.section in KIND;

/** One list, newest first. blog-index.css lays the first case out wide, the next nine as cards and the rest as rows. */
export default function CaseList({
  cases,
  caseTopics,
  locale,
}: {
  cases: Case[];
  caseTopics: Map<string, number[]>;
  locale: BlogLocale;
}) {
  return (
    <ol className="case-list">
      {cases.map((note, index) => {
        const KindIcon = ICONS[SECTION_ICON[note.section]];
        return (
          <li
            key={note.slug}
            data-case-topics={caseTopics.get(note.slug)?.join(" ") ?? ""}
          >
            <NextLink
              href={blogPath(locale, `/${note.slug}`)}
              className="case-link"
              data-case-link
              aria-labelledby={`case-${note.slug}`}
            >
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
                <h3 id={`case-${note.slug}`}>{mosaic(note.title, locale)}</h3>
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
                <PostArt
                  note={note}
                  size={index === 0 ? "feature" : "card"}
                  className="case-art"
                />
              </div>
            </NextLink>
          </li>
        );
      })}
    </ol>
  );
}
