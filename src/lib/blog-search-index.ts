import type { BlogLocale } from "./blog-locale";
import { searchDocs, type SearchDoc } from "./blog-search";
import { getNotes, getSearchBodies, type Section } from "./devlog";

export type IndexedNote = SearchDoc & { section: Section; body: string };

/** Everything the search field matches and shows, served as one static file per edition. */
export function searchIndex(locale: BlogLocale): IndexedNote[] {
  const notes = getNotes({ locale });
  const bodies = getSearchBodies({ locale });
  const sections = new Map(notes.map((n) => [n.slug, n.section]));
  const others = getNotes({ locale: locale === "en" ? "zh-Hans" : "en" });
  return searchDocs(notes, others).map((doc) => ({
    ...doc,
    section: sections.get(doc.slug)!,
    body: bodies[doc.slug] ?? "",
  }));
}
