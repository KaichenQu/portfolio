import { Layers, List } from "lucide-react";
import NextLink from "next/link";
import { Suspense } from "react";
import { blogPath, sectionLabel, type BlogLocale } from "@/lib/blog-locale";
import { ART_KIND, noteIcon } from "@/lib/blog-art";
import { getNotes, type Note } from "@/lib/devlog";
import { SECTION_ICON } from "@/lib/note-icons";
import { pageMetadata } from "@/lib/seo";
import BlogIndexInteractions from "./blog-index-interactions";
import CaseList, { isCase } from "./case-list";
import { languageAlternates } from "./language-link";
import { ICONS } from "./note-icons";
import { noteTitle } from "./note-title";
import { INITIAL_TOPIC_SCRIPT } from "./topic-filter";
import "./blog-index.css";

const OTHER_SECTIONS = [
  "Techniques",
  "Lessons",
  "Cheatsheets",
  "Glossary",
] as const;

type IndexCopy = {
  title: string;
  description: string;
  casesTitle: string;
  topicsTitle: string;
  topicsLabel: string;
  notebook: string;
  all: string;
  viewTopic: string;
  empty: string;
  noMatches: string;
  counts: Record<
    (typeof OTHER_SECTIONS)[number],
    [singular: string, plural: string]
  >;
};

const COPY: Record<BlogLocale, IndexCopy> = {
  en: {
    title: "DevLog",
    description:
      "An engineering notebook: how a bug was tracked down step by step, and how architecture and design trade-offs were made.",
    casesTitle: "Cases",
    topicsTitle: "Topics",
    topicsLabel: "Case topics",
    notebook: "Notebook",
    all: "All",
    viewTopic: "View topic",
    empty: "No notes yet.",
    noMatches: "No matching cases.",
    counts: {
      Techniques: ["technique", "techniques"],
      Lessons: ["lesson", "lessons"],
      Glossary: ["term", "terms"],
      Cheatsheets: ["cheatsheet", "cheatsheets"],
    },
  },
  "zh-Hans": {
    title: "工程笔记",
    description: "记录软件故障的排查过程，以及架构和设计中的取舍。",
    casesTitle: "案例",
    topicsTitle: "主题",
    topicsLabel: "案例主题",
    notebook: "笔记本",
    all: "全部",
    viewTopic: "查看主题",
    empty: "暂无笔记。",
    noMatches: "没有匹配的案例。",
    counts: {
      Techniques: ["项技术", "项技术"],
      Lessons: ["篇教训", "篇教训"],
      Glossary: ["个术语", "个术语"],
      Cheatsheets: ["份速查", "份速查"],
    },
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
  if (fallback.length) {
    const order = new Map(fallback.map(({ slug }, i) => [slug, i]));
    notes.sort(
      (a, b) =>
        (b.date ?? "").localeCompare(a.date ?? "") ||
        (order.get(a.slug) ?? order.size) - (order.get(b.slug) ?? order.size),
    );
  }
  const cases = notes.filter(isCase);
  const noteTopics = new Map<string, number[]>(
    notes.map((note) => [note.slug, []]),
  );
  const bySlug = new Map(notes.map((note) => [note.slug, note]));
  const indexPath = blogPath(locale);
  const topics = notes
    .filter((note) => note.section === "Maps")
    .map((note, index) => {
      const id = index + 1;
      let count = 0;
      const otherNotes: Note[] = [];
      for (const slug of note.links) {
        const linked = bySlug.get(slug);
        if (!linked) continue;
        noteTopics.get(slug)!.push(id);
        if (isCase(linked)) count++;
        else otherNotes.push(linked);
      }
      const summary = OTHER_SECTIONS.flatMap((section) => {
        const total = otherNotes.filter(
          (linked) => linked.section === section,
        ).length;
        return total
          ? [`${total} ${copy.counts[section][total === 1 ? 0 : 1]}`]
          : [];
      }).join(" · ");
      return {
        id,
        slug: note.slug,
        Icon: noteIcon(note),
        title: note.title,
        count,
        summary,
        href: blogPath(locale, `/${note.slug}`),
      };
    });
  const tabs = [
    {
      id: 0,
      slug: "",
      Icon: Layers,
      title: copy.all,
      count: cases.length,
      href: indexPath,
    },
    ...topics,
  ];
  // The All view hides nothing but the other topics' counts.
  const topicStyles = [{ id: 0, count: cases.length }, ...topics]
    .map(({ id, count }) => {
      const root = `.blog-index[data-topic="${id}"]`;
      const hidden = [
        `${root} [data-topic-count]:not([data-topic-count="${id}"])`,
        ...(id ? [`${root} [data-topics]:not([data-topics~="${id}"])`] : []),
      ];
      return `${hidden.join(", ")} { display: none; }
      ${root} [data-topic-summary="${id}"]${count === 0 ? `, ${root} [data-empty-cases]` : ""} { display: block; }`;
    })
    .join("\n");
  const topicsOf = (note: Note) => noteTopics.get(note.slug)!;
  const sections = OTHER_SECTIONS.map((section) => {
    const group = notes.filter((note) => note.section === section);
    return {
      section,
      id: section.toLowerCase(),
      label: sectionLabel(section, locale),
      Icon: ICONS[SECTION_ICON[section]],
      notes: group,
      topicIds: [...new Set(group.flatMap(topicsOf))],
    };
  }).filter((group) => group.notes.length > 0);

  function topicNav(fallbackLinks = false) {
    return (
      <nav
        aria-label={copy.topicsLabel}
        data-topic-tabs={fallbackLinks ? undefined : ""}
      >
        <p className="index-rail-title">
          <List aria-hidden />
          {copy.topicsTitle}
        </p>
        <ul>
          {tabs.map(({ id, slug, Icon, title, count, href }) => {
            return (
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
                  <Icon aria-hidden />
                  <span>{noteTitle(title, locale)}</span>{" "}
                  <span className="index-topic-count">{count}</span>
                </NextLink>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <main
      className="blog-index blog-wrap"
      data-blog-index
      data-topic="0"
      suppressHydrationWarning
    >
      {topics.length > 0 && (
        <div className="index-rail">
          <style>{topicStyles}</style>
          {topicNav()}
          <noscript>
            <style>{".blog-index [data-topic-tabs] { display: none; }"}</style>
            {topicNav(true)}
          </noscript>
          <script dangerouslySetInnerHTML={{ __html: INITIAL_TOPIC_SCRIPT }} />
        </div>
      )}
      <div className="index-main">
        <h1>{copy.title}</h1>
        {notes.length === 0 ? (
          <p className="index-note">{copy.empty}</p>
        ) : (
          <>
            <section aria-labelledby="index-cases-title">
              <h2 id="index-cases-title" tabIndex={-1} className="sr-only">
                {copy.casesTitle}
              </h2>
              {topics.map(({ id, title, href, summary }) => (
                <p className="index-note" data-topic-summary={id} key={id}>
                  <NextLink
                    href={href}
                    aria-label={`${copy.viewTopic} ${title}`}
                  >
                    {copy.viewTopic}
                  </NextLink>
                  {summary && (
                    <>
                      {" "}
                      · <span>{summary}</span>
                    </>
                  )}
                </p>
              ))}
              <p
                className="index-note"
                data-empty-cases={cases.length > 0 ? "" : undefined}
                role="status"
              >
                {copy.noMatches}
              </p>
              <CaseList cases={cases} noteTopics={noteTopics} locale={locale} />
            </section>
            {sections.length > 0 && (
              <section
                className="index-notebook"
                data-topics={sections.flatMap((s) => s.topicIds).join(" ")}
                aria-labelledby="index-notebook-title"
              >
                <h2 id="index-notebook-title">{copy.notebook}</h2>
                <ul className="index-tiles">
                  {sections.map(
                    ({ section, id, label, Icon, notes, topicIds }) => (
                      <li key={id} data-topics={topicIds.join(" ")}>
                        <a href={`#${id}`} data-kind={ART_KIND[section]}>
                          <Icon aria-hidden />
                          <span>
                            {label}{" "}
                            {[0, ...topicIds].map((topic) => (
                              <b key={topic} data-topic-count={topic}>
                                {topic
                                  ? notes.filter((note) =>
                                      topicsOf(note).includes(topic),
                                    ).length
                                  : notes.length}
                              </b>
                            ))}
                          </span>
                        </a>
                      </li>
                    ),
                  )}
                </ul>
                {sections.map(
                  ({ section, id, label, Icon, notes, topicIds }) => (
                    <section
                      key={id}
                      aria-labelledby={id}
                      data-topics={topicIds.join(" ")}
                    >
                      <h3 id={id}>
                        <Icon aria-hidden />
                        {label}
                      </h3>
                      <ul className="blog-rows">
                        {notes.map((note) => {
                          const TopicIcon = noteIcon(note);
                          return (
                            <li
                              key={note.slug}
                              data-topics={topicsOf(note).join(" ")}
                            >
                              <NextLink
                                href={blogPath(locale, `/${note.slug}`)}
                                prefetch={false}
                              >
                                {section !== "Glossary" && (
                                  <TopicIcon aria-hidden />
                                )}
                                <span className="blog-row-title">
                                  {noteTitle(note.title, locale)}
                                </span>
                              </NextLink>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ),
                )}
              </section>
            )}
            <Suspense fallback={null}>
              <BlogIndexInteractions />
            </Suspense>
          </>
        )}
      </div>
    </main>
  );
}
