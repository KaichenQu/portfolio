import { Calendar, CircleCheck, CircleDashed, CircleDot } from "lucide-react";
import NextLink from "next/link";
import {
  blogPath,
  kindLabel,
  statusLabel,
  type BlogLocale,
} from "@/lib/blog-locale";
import type { Note } from "@/lib/devlog";
import { SECTION_ICON } from "@/lib/note-icons";
import { mosaic } from "@/components/blog/mosaic";
import { ICONS } from "@/components/blog/note-icons";
import { noteTitle } from "@/components/blog/note-title";
import { NoteTile } from "@/components/blog/post-art";

export function noteDate(date: string, locale: BlogLocale) {
  return new Date(date).toLocaleDateString(
    locale === "zh-Hans" ? "zh-CN" : "en-US",
    {
      timeZone: "UTC",
      year: "numeric",
      month: locale === "zh-Hans" ? "long" : "short",
      day: "numeric",
    },
  );
}

/** The status as an icon and its word. */
export function StatusBadge({
  status,
  locale = "en",
}: {
  status?: string;
  locale?: BlogLocale;
}) {
  if (!status) return null;
  const Icon =
    status === "solved"
      ? CircleCheck
      : status === "wip"
        ? CircleDashed
        : CircleDot;
  return (
    <span className="blog-status" data-status={status}>
      <Icon aria-hidden />
      {statusLabel(status, locale)}
    </span>
  );
}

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

/** One row per note: its icon, title and summary, then kind, date and status. */
export function NoteList({
  notes,
  locale = "en",
}: {
  notes: Note[];
  locale?: BlogLocale;
}) {
  return (
    <ul className="blog-rows">
      {notes.map((n) => {
        const KindIcon = ICONS[SECTION_ICON[n.section]];
        return (
          <li key={n.slug}>
            <NextLink href={blogPath(locale, `/${n.slug}`)}>
              <NoteTile note={n} />
              <span className="min-w-0">
                <span className="blog-row-title">
                  {noteTitle(n.title, locale)}
                </span>
                {n.summary && (
                  <span className="blog-row-summary line-clamp-1">
                    {mosaic(n.summary, locale)}
                  </span>
                )}
                <span className="blog-meta">
                  <span>
                    <KindIcon aria-hidden />
                    {kindLabel(n.section, locale)}
                  </span>
                  {n.date && (
                    <span>
                      <Calendar aria-hidden />
                      <time dateTime={n.date}>{noteDate(n.date, locale)}</time>
                    </span>
                  )}
                  <StatusBadge status={n.status} locale={locale} />
                </span>
              </span>
            </NextLink>
          </li>
        );
      })}
    </ul>
  );
}
