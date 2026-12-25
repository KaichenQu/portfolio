import type { Metadata } from "next";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CircleCheck,
  CircleDot,
  Clock,
  Link2,
  List,
  Tag,
} from "lucide-react";
import CodeCopy from "@/components/blog/code-copy";
import { languageAlternates } from "@/components/blog/language-link";
import Mermaid from "@/components/blog/mermaid";
import { mosaic } from "@/components/blog/mosaic";
import { ICONS, NoteIconSprite } from "@/components/blog/note-icons";
import { noteDate, TagList } from "@/components/blog/note-list";
import { noteTitle } from "@/components/blog/note-title";
import { hasCover, PostArt } from "@/components/blog/post-art";
import { noteIcon } from "@/lib/blog-art";
import TocSpy from "@/components/blog/toc-spy";
import {
  getBacklinks,
  getNote,
  getNotes,
  renderNote,
  type Note,
} from "@/lib/devlog";
import {
  blogPath,
  kindLabel,
  readingTime,
  statusLabel,
  type BlogLocale,
} from "@/lib/blog-locale";
import { headingIcon, SECTION_ICON } from "@/lib/note-icons";
import { pageMetadata, SITE_URL } from "@/lib/seo";
import "./note-body.css";

type Props = { params: Promise<{ slug: string }> };

export async function noteMetadata(
  { params }: Props,
  locale: BlogLocale,
): Promise<Metadata> {
  const { slug } = await params;
  const note = getNote(slug, { locale });
  if (!note) return {};
  const suffix = `/${note.slug}`;
  const twin = getNote(slug, { locale: locale === "en" ? "zh-Hans" : "en" });
  // Both editions use the English route's generated Open Graph image.
  const metadata = pageMetadata(
    blogPath(locale, suffix),
    note.title,
    note.description,
    {
      type: "article",
      locale: locale === "zh-Hans" ? "zh_CN" : "en_US",
      publishedTime: note.date,
      tags: note.tags,
    },
    {
      url: `/blog/${note.slug}/opengraph-image`,
      width: 1200,
      height: 630,
      alt: locale === "en" ? note.title : (twin?.title ?? note.title),
    },
  );
  if (twin)
    metadata.alternates = {
      ...metadata.alternates,
      languages: languageAlternates(suffix),
    };
  return metadata;
}

/** The notes before and after this one in time: among all cases for a case, else in its section. */
function neighbours(note: Note, locale: BlogLocale) {
  const shelf = (n: Note) =>
    n.section.endsWith("cases") ? "cases" : n.section;
  const notes = getNotes({ locale }).filter((n) => shelf(n) === shelf(note));
  const at = notes.findIndex((n) => n.slug === note.slug);
  return { older: notes[at + 1], newer: notes[at - 1] };
}

export default async function NotePage({
  params,
  locale,
}: Props & { locale: BlogLocale }) {
  const { slug } = await params;
  const note = getNote(slug, { locale });
  if (!note) notFound();
  const zh = locale === "zh-Hans";
  const { html, dek, toc, related, hasMermaid } = await renderNote(note, {
    locale,
  });
  // A note already listed under "Related" is not listed again.
  const backlinks = getBacklinks(note.slug, { locale }).filter(
    (b) => !related.includes(b.slug),
  );
  const { older, newer } = neighbours(note, locale);
  const KindIcon = ICONS[SECTION_ICON[note.section]];
  const TopicIcon = noteIcon(note);
  const StatusIcon = note.status === "solved" ? CircleCheck : CircleDot;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: note.title,
    description: note.description,
    ...(note.date && { datePublished: note.date }),
    keywords: note.tags.join(", "),
    url: SITE_URL + blogPath(locale, `/${note.slug}`),
    inLanguage: locale,
    author: {
      "@type": "Person",
      "@id": `${SITE_URL}/#person`,
      name: "Kelson Qu",
      url: SITE_URL,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <nav aria-label={zh ? "面包屑导航" : "Breadcrumb"} className="note-crumb">
        <div className="blog-wrap">
          <NextLink href={blogPath(locale)}>
            {zh ? "工程笔记" : "DevLog"}
          </NextLink>
          <span aria-hidden>/</span>
          <span aria-current="page">{mosaic(note.title, locale)}</span>
        </div>
      </nav>
      <main className="blog-wrap note-main">
        <article>
          <header className="note-head">
            <div className="note-title">
              {hasCover(note) ? (
                <PostArt note={note} className="note-banner" banner />
              ) : (
                <TopicIcon aria-hidden className="note-topic" />
              )}
              <h1>{noteTitle(note.title, locale)}</h1>
              {dek && (
                <p
                  className="note-dek"
                  dangerouslySetInnerHTML={{ __html: dek }}
                />
              )}
            </div>
            <dl className="note-facts">
              <div>
                <KindIcon aria-hidden strokeWidth={1.75} />
                <dt>{zh ? "类型" : "Kind"}</dt>
                <dd>{kindLabel(note.section, locale)}</dd>
              </div>
              {note.status && (
                <div data-status={note.status}>
                  <StatusIcon aria-hidden strokeWidth={1.75} />
                  <dt>{zh ? "状态" : "Status"}</dt>
                  <dd>{statusLabel(note.status, locale)}</dd>
                </div>
              )}
              {note.date && (
                <div>
                  <Calendar aria-hidden strokeWidth={1.75} />
                  <dt>{zh ? "日期" : "Date"}</dt>
                  <dd>
                    <time dateTime={note.date}>
                      {noteDate(note.date, locale)}
                    </time>
                  </dd>
                </div>
              )}
              <div>
                <Clock aria-hidden strokeWidth={1.75} />
                <dt>{zh ? "篇幅" : "Length"}</dt>
                <dd>{readingTime(note.readingMinutes, locale)}</dd>
              </div>
              {note.tags.length > 0 && (
                <div className="note-tags">
                  <Tag aria-hidden strokeWidth={1.75} />
                  <dt>{zh ? "标签" : "Tags"}</dt>
                  <dd>
                    <TagList tags={note.tags} locale={locale} />
                  </dd>
                </div>
              )}
            </dl>
          </header>

          {toc.filter((t) => t.depth === 2).length > 1 && (
            <nav aria-labelledby="toc-title" className="note-toc">
              <h2 id="toc-title">
                <List aria-hidden strokeWidth={1.75} />
                {zh ? "目录" : "Contents"}
              </h2>
              <ul>
                {toc.map((t) => {
                  const icon =
                    t.depth === 2 && headingIcon(t.text, note.section);
                  const Icon = icon && ICONS[icon];
                  return (
                    <li key={t.id} data-depth={t.depth}>
                      <a href={`#${t.id}`}>
                        {Icon && <Icon aria-hidden strokeWidth={1.75} />}
                        <span>{mosaic(t.text, locale)}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
              <TocSpy />
            </nav>
          )}

          <div className="note-text">
            <NoteIconSprite html={html} />
            <div id="note-body" dangerouslySetInnerHTML={{ __html: html }} />
            {html.includes('class="code-copy"') && <CodeCopy locale={locale} />}
            {hasMermaid && <Mermaid locale={locale} />}
            {backlinks.length > 0 && (
              <nav aria-labelledby="backlinks-title">
                <h2 id="backlinks-title">
                  <Link2 aria-hidden strokeWidth={1.75} />
                  {zh ? "反向链接" : "Backlinks"}
                </h2>
                <ul className="note-rows">
                  {backlinks.map((b) => {
                    const Icon = ICONS[SECTION_ICON[b.section]];
                    return (
                      <li key={b.slug}>
                        <Icon aria-hidden strokeWidth={1.75} />
                        <NextLink href={blogPath(locale, `/${b.slug}`)}>
                          {mosaic(b.title, locale)}
                        </NextLink>
                        <small>{kindLabel(b.section, locale)}</small>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            )}
          </div>
        </article>

        {(older || newer) && (
          <nav
            aria-label={zh ? "上一篇与下一篇" : "Previous and next"}
            className="note-turn"
          >
            {older && (
              <NextLink href={blogPath(locale, `/${older.slug}`)} rel="prev">
                <span className="note-turn-label">
                  <ArrowLeft aria-hidden strokeWidth={1.75} />
                  {zh ? "上一篇" : "Previous"}
                </span>
                <span className="note-turn-title">
                  {noteTitle(older.title, locale)}
                </span>
                <PostArt note={older} className="note-turn-art" />
              </NextLink>
            )}
            {newer && (
              <NextLink href={blogPath(locale, `/${newer.slug}`)} rel="next">
                <span className="note-turn-label">
                  <ArrowRight aria-hidden strokeWidth={1.75} />
                  {zh ? "下一篇" : "Next"}
                </span>
                <span className="note-turn-title">
                  {noteTitle(newer.title, locale)}
                </span>
                <PostArt note={newer} className="note-turn-art" />
              </NextLink>
            )}
          </nav>
        )}
      </main>
    </>
  );
}
