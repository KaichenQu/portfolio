import NextLink from "next/link";
import { Suspense } from "react";
import { blogPath, sectionLabel, type BlogLocale } from "@/lib/blog-locale";
import { getNotes, SECTIONS, type Note } from "@/lib/devlog";
import { pageMetadata } from "@/lib/seo";
import BlogIndexInteractions from "./blog-index-interactions";
import NoteSearch from "./explorer";
import { languageAlternates } from "./language-link";
import {
  byMonth,
  monthName,
  noteKind,
  NoteRows,
  shortDate,
  Timeline,
  topicIds,
} from "./note-list";
import { noteTitle } from "./note-title";
import { hasCover, PostArt } from "./post-art";
import { INITIAL_TOPIC_SCRIPT } from "./topic-filter";
import "./blog-index.css";

/** Reference shelves: listed below the timeline whether or not they are dated. */
const SHELVES = ["Maps", "Cheatsheets", "Glossary"];

const COPY = {
  en: {
    title: "DevLog",
    description:
      "An engineering notebook: how a bug was tracked down step by step, and how architecture and design trade-offs were made.",
    skip: "Skip to notes",
    topics: "Topics",
    all: "All",
    empty: "No notes yet.",
    noMatches: "No matching notes.",
  },
  "zh-Hans": {
    title: "工程笔记",
    description: "记录软件故障的排查过程，以及架构和设计中的取舍。",
    skip: "跳到笔记",
    topics: "主题",
    all: "全部",
    empty: "暂无笔记。",
    noMatches: "没有匹配的笔记。",
  },
};

export function indexMetadata(locale: BlogLocale) {
  const { title, description } = COPY[locale];
  const metadata = pageMetadata(blogPath(locale), title, description, {
    type: "website",
    locale: locale === "zh-Hans" ? "zh_CN" : "en_US",
  });
  return {
    ...metadata,
    alternates: { ...metadata.alternates, languages: languageAlternates("") },
  };
}

export default function BlogIndex({ locale }: { locale: BlogLocale }) {
  const copy = COPY[locale];
  const notes = [...getNotes({ locale })];
  const fallback =
    locale === "zh-Hans" && notes.length ? getNotes({ locale: "en" }) : [];
  const order = new Map(fallback.map(({ slug }, i) => [slug, i]));
  notes.sort(
    (a, b) =>
      (b.date ?? "").localeCompare(a.date ?? "") ||
      (order.get(a.slug) ?? order.size) - (order.get(b.slug) ?? order.size),
  );

  // A map is a topic: the notes it links to, and the map itself.
  const noteTopics = new Map<string, number[]>(
    notes.map((note) => [note.slug, []]),
  );
  const topicsOf = (note: Note) => noteTopics.get(note.slug)!;
  const indexPath = blogPath(locale);
  const topics = notes
    .filter((note) => note.section === "Maps")
    .map((map, index) => {
      const id = index + 1;
      noteTopics.get(map.slug)!.push(id);
      let count = 0;
      for (const slug of map.links) {
        const ids = noteTopics.get(slug);
        if (!ids || ids.includes(id)) continue;
        ids.push(id);
        count++;
      }
      return {
        id,
        slug: map.slug,
        title: map.title,
        count,
        href: blogPath(locale, `/${map.slug}`),
      };
    });
  const total = notes.filter((note) => note.section !== "Maps").length;
  const tabs = [
    { id: 0, slug: "", title: copy.all, count: total, href: indexPath },
    ...topics,
  ];

  const dated = notes.filter((n) => n.date && !SHELVES.includes(n.section));
  // The newest note with a drawing leads; without any drawing, the newest note.
  const lead = dated.find(hasCover) ?? dated[0];
  const rest = dated.filter((n) => n !== lead);
  const shelves = SECTIONS.map(([, section]) => ({
    section,
    id: `shelf-${section.replace(/ /g, "-")}`,
    notes: notes.filter((n) => n.section === section && !dated.includes(n)),
  })).filter((shelf) => shelf.notes.length > 0);

  // The All view hides nothing but the other topics' links.
  const topicStyles = [{ id: 0, count: total }, ...topics]
    .map(({ id, count }) => {
      const root = `.blog-index[data-topic="${id}"]`;
      const hidden = id
        ? `${root} [data-topics]:not([data-topics~="${id}"]) { display: none; }\n`
        : "";
      const shown = [
        `${root} [data-topic-link="${id}"]`,
        ...(count === 0 ? [`${root} [data-empty-topic]`] : []),
      ];
      return `${hidden}${shown.join(", ")} { display: block; }`;
    })
    .join("\n");

  function topicNav(fallbackLinks = false) {
    return (
      <nav
        aria-label={copy.topics}
        data-topic-tabs={fallbackLinks ? undefined : ""}
      >
        <p className="index-rail-title">{copy.topics}</p>
        <ul>
          {tabs.map(({ id, slug, title, count, href }) => (
            <li key={id}>
              <NextLink
                href={
                  fallbackLinks || !slug
                    ? href
                    : `${indexPath}?topic=${encodeURIComponent(slug)}`
                }
                scroll={false}
                prefetch={false}
                data-topic-tab={fallbackLinks ? undefined : id}
                data-topic-slug={fallbackLinks ? undefined : slug}
                aria-current={id === 0 ? "page" : undefined}
                suppressHydrationWarning
              >
                <span>{noteTitle(title, locale)}</span>{" "}
                <span className="index-topic-count">{count}</span>
              </NextLink>
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  const rail = (
    <>
      {topics.length > 0 && (
        <>
          <style>{topicStyles}</style>
          {topicNav()}
          <noscript>
            <style>{".blog-index [data-topic-tabs] { display: none; }"}</style>
            {topicNav(true)}
          </noscript>
          <script dangerouslySetInnerHTML={{ __html: INITIAL_TOPIC_SCRIPT }} />
        </>
      )}
      {byMonth(rest).map(([year, months]) => (
        <nav
          key={year}
          className="index-jumps"
          aria-label={year}
          data-topics={topicIds(
            months.flatMap(([, group]) => group),
            topicsOf,
          )}
        >
          <p className="index-rail-title">{year}</p>
          <ul>
            {months.map(([month, group]) => (
              <li key={month} data-topics={topicIds(group, topicsOf)}>
                <a href={`#m-${month}`}>{monthName(group[0].date!, locale)}</a>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </>
  );

  const leadKind = lead && noteKind(lead, locale);
  return (
    <main
      className="blog-index blog-wrap"
      data-blog-index
      data-topic="0"
      suppressHydrationWarning
    >
      <a href="#index-title" className="blog-index-skip">
        {copy.skip}
      </a>
      <h1 id="index-title" tabIndex={-1} className="sr-only">
        {copy.title}
      </h1>
      <NoteSearch locale={locale} rail={rail}>
        {notes.length === 0 && <p className="index-note">{copy.empty}</p>}
        {topics.map(({ id, title, href }) => (
          <p className="index-note" data-topic-link={id} key={id}>
            <NextLink href={href}>{noteTitle(title, locale)}</NextLink>
          </p>
        ))}
        <p className="index-note" data-empty-topic role="status">
          {copy.noMatches}
        </p>
        {lead && (
          <NextLink
            href={blogPath(locale, `/${lead.slug}`)}
            className="index-lead"
            data-topics={topicIds([lead], topicsOf)}
            data-row-link
          >
            <PostArt note={lead} className="index-lead-art" />
            <div className="index-lead-text">
              <p>
                <time dateTime={lead.date}>
                  {shortDate(lead.date!, locale)}
                </time>
                <span>{leadKind.kind}</span>
                {leadKind.tag && <span>{leadKind.tag}</span>}
                <span>
                  {locale === "zh-Hans"
                    ? `${lead.readingMinutes} 分钟`
                    : `${lead.readingMinutes} min`}
                </span>
              </p>
              <h2>{noteTitle(lead.title, locale)}</h2>
            </div>
          </NextLink>
        )}
        <Timeline notes={rest} locale={locale} topicsOf={topicsOf} />
        {shelves.map(({ section, id, notes }) => (
          <section
            key={id}
            className="note-group note-shelf"
            aria-labelledby={id}
            data-topics={topicIds(notes, topicsOf)}
          >
            <h2 id={id}>{sectionLabel(section, locale)}</h2>
            <NoteRows notes={notes} locale={locale} topicsOf={topicsOf} />
          </section>
        ))}
      </NoteSearch>
      <Suspense fallback={null}>
        <BlogIndexInteractions />
      </Suspense>
    </main>
  );
}
