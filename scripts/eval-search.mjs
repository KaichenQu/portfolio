// Runs a look-up set through the search matcher over the synced notes, beside
// the old title-or-tag substring rule. Usage: node scripts/eval-search.mjs <set.json>
import fs from "node:fs";
import path from "node:path";
// vitest re-exports its own Vite, which is not a direct dependency here.
import { createViteServer as createServer } from "vitest/node";

const set = process.argv[2];
if (!set) throw new Error("Usage: node scripts/eval-search.mjs <set.json>");
const lookups = JSON.parse(fs.readFileSync(set, "utf8"));

const server = await createServer({
  configFile: path.resolve(import.meta.dirname, "../vitest.config.ts"),
  server: { middlewareMode: true, ws: false, watch: null },
  appType: "custom",
  logLevel: "error",
});
try {
  const { getSearchBodies, getNotes, slugify, SECTIONS } =
    await server.ssrLoadModule("/src/lib/devlog.ts");
  const { searchNotes, searchDocs } = await server.ssrLoadModule(
    "/src/lib/blog-search.ts",
  );

  const editions = ["en", "zh-Hans"].map((locale) => {
    const notes = getNotes({ locale });
    const docs = searchDocs(
      notes,
      getNotes({ locale: locale === "en" ? "zh-Hans" : "en" }),
    );
    // The old panel listed matches section by section.
    const panel = SECTIONS.flatMap(([, s]) =>
      notes.filter((n) => n.section === s),
    );
    return { locale, docs, panel, bodies: getSearchBodies({ locale }) };
  });
  if (!editions[0].docs.length)
    throw new Error("No synced notes; run devlog:sync");

  const old = (panel, query) => {
    const q = query.trim().toLowerCase();
    return panel.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q)),
    );
  };
  const rank = (results, wanted) => {
    const i = results.findIndex((r) => wanted.has(r.slug));
    return i < 0 ? null : i + 1;
  };

  const rows = lookups.map(({ query, lang, expected, published }) => {
    const wanted = new Set(expected.map(slugify));
    return {
      query,
      lang,
      published,
      ranks: editions.map(({ docs, panel, bodies }) => ({
        old: rank(old(panel, query), wanted),
        noBody: rank(searchNotes(docs, query), wanted),
        new: rank(searchNotes(docs, query, bodies), wanted),
      })),
    };
  });

  const show = (r) => String(r ?? "-").padStart(4);
  editions.forEach(({ locale }, i) => {
    console.log(`\n${path.basename(set)} on ${locale} (rank of expected note)`);
    console.log(" old  new  lang query");
    for (const { query, lang, ranks, published } of rows)
      console.log(
        `${show(ranks[i].old)} ${show(ranks[i].new)}  ${lang.padEnd(4)} ${query}${published ? "" : "  [unpublished]"}`,
      );
    for (const [name, keep] of [
      [
        `${locale === "en" ? "en" : "zh"} queries`,
        (r) => r.lang === (locale === "en" ? "en" : "zh"),
      ],
      ["all queries", () => true],
    ]) {
      const found = rows.filter((r) => r.published && keep(r));
      const top = (k) =>
        found.filter((r) => r.ranks[i][k] && r.ranks[i][k] <= 5).length;
      console.log(
        `top 5, ${name}: old ${top("old")}/${found.length}, new ${top("new")}/${found.length} (before the index arrives ${top("noBody")})`,
      );
    }
  });
  const hidden = rows.filter((r) => !r.published);
  console.log(
    `\nunpublished (excluded from totals): ${hidden.length}; found anyway: ${hidden.filter((r) => r.ranks.some((x) => x.new && x.new <= 5)).length}`,
  );
} finally {
  await server.close();
}
