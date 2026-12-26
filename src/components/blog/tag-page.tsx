import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { languageAlternates } from "@/components/blog/language-link";
import KeepOpen from "@/components/blog/keep-open";
import { NoteRows, Shelves, Timeline } from "@/components/blog/note-list";
import "./blog-index.css";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import { getNotes, getTags } from "@/lib/devlog";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ tag: string }> };

// Each published tag has two landing pages, even when one edition has no notes for it.
export function tagParams() {
  return [
    ...new Set(
      [...getTags(), ...getTags({ locale: "zh-Hans" })].map(({ tag }) => tag),
    ),
  ].map((tag) => ({ tag }));
}

export async function tagMetadata(
  { params }: Props,
  locale: BlogLocale,
): Promise<Metadata> {
  const { tag } = await params;
  const zh = locale === "zh-Hans";
  const suffix = `/tags/${encodeURIComponent(tag)}`;
  const metadata = pageMetadata(
    blogPath(locale, suffix),
    zh ? `标签 #${tag}` : `#${tag}`,
    zh ? `带有 #${tag} 标签的工程笔记。` : `DevLog notes tagged ${tag}.`,
    { type: "website", locale: zh ? "zh_CN" : "en_US" },
  );
  return {
    ...metadata,
    alternates: {
      ...metadata.alternates,
      languages: languageAlternates(suffix),
    },
  };
}

export default async function TagPage({
  params,
  locale,
}: Props & { locale: BlogLocale }) {
  const { tag } = await params;
  const zh = locale === "zh-Hans";
  const notes = getNotes({ locale }).filter((n) => n.tags.includes(tag));
  if (
    notes.length === 0 &&
    !getTags({ locale: zh ? "en" : "zh-Hans" }).some((t) => t.tag === tag)
  )
    notFound();

  // A long tag folds like the index does.
  const fold = notes.length > 24;
  const dated = notes.filter((n) => n.date);
  const undated = notes.filter((n) => !n.date);

  return (
    <main className="blog-tag-page blog-wrap" data-folds>
      <h1>#{tag}</h1>
      {notes.length > 0 ? (
        <>
          <Timeline notes={dated} locale={locale} fold={fold} />
          {fold ? (
            // Open when there is nothing above it to read.
            <Shelves notes={undated} locale={locale} open={!dated.length} />
          ) : (
            undated.length > 0 && (
              <div className="note-group note-shelf">
                <NoteRows notes={undated} locale={locale} />
              </div>
            )
          )}
          {fold && <KeepOpen />}
        </>
      ) : (
        <p>
          {zh
            ? "此标签下暂无中文笔记。"
            : "No English notes with this tag yet."}
        </p>
      )}
    </main>
  );
}
