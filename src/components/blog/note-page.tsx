import type { Metadata } from "next";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import CodeCopy from "@/components/blog/code-copy";
import { languageAlternates } from "@/components/blog/language-link";
import Mermaid from "@/components/blog/mermaid";
import { mosaic } from "@/components/blog/mosaic";
import { ICONS, NoteIconSprite } from "@/components/blog/note-icons";
import { TagList } from "@/components/blog/note-list";
import { noteTitle } from "@/components/blog/note-title";
import { hasCover, PostArt } from "@/components/blog/post-art";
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
import { SECTION_ICON } from "@/lib/note-icons";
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
  const { html, toc, related, hasMermaid } = await renderNote(note, {
    locale,
  });
  // The tags go between the text and its "Related" section, when that is the last one.
  const cut = html.search(/<h2 id="[^"]*">(?:Related|相关(?:笔记)?)<\/h2>/i);
  const split = cut >= 0 && html.indexOf("<h2", cut + 1) < 0;
  const body = split ? html.slice(0, cut) : html;
  const relatedHtml = split ? html.slice(cut) : "";
  // A note already listed under "Related" is not listed again.
  const backlinks = getBacklinks(note.slug, { locale }).filter(
    (b) => !related.includes(b.slug),
  );
  const { older, newer } = neighbours(note, locale);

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
      <main className="blog-wrap note-main">
        <article>
          <header className="note-head">
            <h1>{noteTitle(note.title, locale)}</h1>
            <div className="note-meta">
              <span>{kindLabel(note.section, locale)}</span>
              {note.status && (
                <span data-status={note.status}>
                  {statusLabel(note.status, locale)}
                </span>
              )}
              {note.date && (
                <time dateTime={note.date}>{note.date.slice(0, 10)}</time>
              )}
              <span>{readingTime(note.readingMinutes, locale)}</span>
            </div>
            {hasCover(note) && <PostArt note={note} className="note-mark" />}
          </header>

          {toc.filter((t) => t.depth === 2).length > 1 && (
            <nav aria-label={zh ? "目录" : "Contents"} className="note-toc">
              <ul>
                {toc.map((t) => (
                  <li key={t.id} data-depth={t.depth}>
                    <a href={`#${t.id}`}>{mosaic(t.text, locale)}</a>
                  </li>
                ))}
              </ul>
              <TocSpy />
            </nav>
          )}

          <div className="note-text">
            <NoteIconSprite html={html} />
            <div id="note-body" dangerouslySetInnerHTML={{ __html: body }} />
            {note.tags.length > 0 && (
              <div className="note-end-tags">
                <TagList tags={note.tags} locale={locale} />
              </div>
            )}
            {relatedHtml && (
              <nav
                aria-label={zh ? "相关" : "Related"}
                className="note-related"
                dangerouslySetInnerHTML={{ __html: relatedHtml }}
              />
            )}
            {html.includes('class="code-copy"') && <CodeCopy locale={locale} />}
            {hasMermaid && <Mermaid locale={locale} />}
            {backlinks.length > 0 && (
              <nav aria-labelledby="backlinks-title">
                <h2 id="backlinks-title">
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
                  {zh ? "上一篇" : "Previous"}
                  {older.date && ` · ${older.date.slice(0, 10)}`}
                </span>
                <span className="note-turn-title">
                  {noteTitle(older.title, locale)}
                </span>
              </NextLink>
            )}
            {newer && (
              <NextLink href={blogPath(locale, `/${newer.slug}`)} rel="next">
                <span className="note-turn-label">
                  {zh ? "下一篇" : "Next"}
                  {newer.date && ` · ${newer.date.slice(0, 10)}`}
                </span>
                <span className="note-turn-title">
                  {noteTitle(newer.title, locale)}
                </span>
              </NextLink>
            )}
          </nav>
        )}
      </main>
    </>
  );
}
