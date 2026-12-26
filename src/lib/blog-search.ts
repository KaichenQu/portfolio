// Ranked note search, shared by the index's search field and scripts/eval-search.mjs.

export type SearchDoc = {
  slug: string;
  title: string;
  aliases: string[];
  tags: string[];
  summary: string;
  date?: string;
  /** The same note's title and aliases in the other edition. */
  alt?: { title: string; aliases: string[] };
};

export type SearchResult = {
  slug: string;
  /** The alias or text around the hit, when the title alone does not show why. */
  snippet?: string;
};

type Indexed = Omit<SearchDoc, "alt">;

/** One edition's docs, each with its twin's names from the other edition. */
export function searchDocs(notes: Indexed[], others: Indexed[]): SearchDoc[] {
  const twins = new Map(others.map((n) => [n.slug, n]));
  return notes.map(({ slug, title, aliases, tags, summary, date }) => {
    const twin = twins.get(slug);
    return {
      slug,
      title,
      aliases,
      tags,
      summary,
      date,
      alt: twin && { title: twin.title, aliases: twin.aliases },
    };
  });
}

const HAN = /\p{Script=Han}/u;

/** Latin words, and overlapping two-character grams of each Chinese run. */
export function searchTerms(query: string): string[] {
  const runs =
    query
      .normalize("NFKC")
      .toLowerCase()
      .match(/\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu) ?? [];
  return [
    ...new Set(
      runs.flatMap((run) =>
        HAN.test(run) && run.length > 2
          ? Array.from({ length: run.length - 1 }, (_, i) =>
              run.slice(i, i + 2),
            )
          : [run],
      ),
    ),
  ];
}

/** A Latin term starts a word (one or two letters must be the whole word); Chinese matches anywhere. */
function matcher(term: string): RegExp {
  if (HAN.test(term)) return new RegExp(term, "iu");
  const end = term.length <= 2 ? "(?![a-z0-9])" : "";
  return new RegExp(`(?<![a-z0-9])${term}${end}`, "iu");
}

const SNIPPET_BEFORE = 24;
const SNIPPET_LENGTH = 90;

const LATIN = /[\p{Script=Latin}\p{N}]/u;
const midWord = (text: string, i: number) =>
  LATIN.test(text[i - 1] ?? "") && LATIN.test(text[i] ?? "");

/** Text around the hit at `at`, cut between words. */
function around(text: string, at: number): string {
  let start = Math.max(0, at - SNIPPET_BEFORE);
  while (start < at && midWord(text, start)) start++;
  const limit = Math.min(text.length, start + SNIPPET_LENGTH);
  let end = limit;
  while (end > at && midWord(text, end)) end--;
  // One word longer than the snippet is cut where it is.
  if (end <= at) end = limit;
  return (
    (start > 0 ? "…" : "") +
    text.slice(start, end).trim() +
    (end < text.length ? "…" : "")
  );
}

/**
 * Notes matching every term first, then partial matches; each by score (where
 * each term hit), then newest. `bodies` is the lazily fetched text by slug.
 */
export function searchNotes(
  docs: SearchDoc[],
  query: string,
  bodies: Record<string, string> = {},
): SearchResult[] {
  const terms = searchTerms(query).map(matcher);
  if (!terms.length) return [];
  return docs
    .flatMap((doc) => {
      const names = [
        doc.title,
        ...doc.aliases,
        ...(doc.alt ? [doc.alt.title, ...doc.alt.aliases] : []),
      ];
      const body = bodies[doc.slug] ?? "";
      // Strongest field first.
      const fields: [number, string][] = [
        [10, names.join("\n")],
        [6, doc.tags.join("\n")],
        [4, doc.slug],
        [2, doc.summary],
        [1, body],
      ];
      let score = 0;
      let matched = 0;
      for (const term of terms) {
        const hit = fields.find(([, text]) => term.test(text));
        if (!hit) continue;
        matched++;
        score += hit[0];
      }
      if (!matched) return [];
      // One name that holds the words together beats words scattered over several.
      const hits = (text: string) => terms.filter((t) => t.test(text)).length;
      const best = names.reduce((a, b) => (hits(b) > hits(a) ? b : a));
      score += (10 * hits(best)) / terms.length;

      let snippet: string | undefined;
      const missing = terms.filter((t) => !t.test(doc.title));
      if (missing.length) {
        const name = names.slice(1).find((n) => missing.some((t) => t.test(n)));
        if (name) snippet = name;
        else
          for (const text of [body, doc.summary]) {
            const found = missing.map((t) => t.exec(text)).find(Boolean);
            if (found) {
              snippet = around(text, found.index);
              break;
            }
          }
      }
      return [
        {
          slug: doc.slug,
          snippet,
          all: matched === terms.length,
          score,
          date: doc.date ?? "",
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.all) - Number(a.all) ||
        b.score - a.score ||
        b.date.localeCompare(a.date),
    )
    .map(({ slug, snippet }) => ({ slug, snippet }));
}
