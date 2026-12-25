import fs from "fs";
import path from "path";
import { Fence, GitBranch, KeyRound, Save } from "lucide-react";
import { describe, expect, it } from "vitest";
import { COVERS, FOCUS } from "@/components/blog/covers";
import { ICONS } from "@/components/blog/note-icons";
import { ART_KIND, noteIcon } from "./blog-art";
import { getNotes } from "./devlog";
import { SECTION_ICON } from "./note-icons";

const blog = path.join(process.cwd(), "src/components/blog");
const slugs = Object.keys(COVERS);
const read = (slug: string) =>
  fs.readFileSync(path.join(blog, "covers", `${slug}.svg`), "utf8");

describe("covers", () => {
  it("draws every case and map, one file per slug and no two alike", () => {
    // Dated, so a case synced later shows its icon instead of failing the suite.
    const drawn = getNotes().filter(
      (n) =>
        n.section === "Maps" ||
        (n.section.endsWith("cases") && n.date! <= "2026-12-25"),
    );
    expect(slugs).toEqual(expect.arrayContaining(drawn.map((n) => n.slug)));
    const files = fs
      .readdirSync(path.join(blog, "covers"))
      .filter((file) => file.endsWith(".svg"));
    expect(files.sort()).toEqual(slugs.map((slug) => `${slug}.svg`).sort());
    expect(new Set(slugs.map(read)).size).toBe(slugs.length);
  });

  it.each(slugs)("%s takes all its colours from the page", (slug) => {
    const svg = read(slug);
    // `<use href="file.svg#cover">` needs the id, and every crop the view box.
    expect(svg).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1200 800" id="cover">/,
    );
    const paints = [...svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)];
    for (const [, paint] of paints)
      expect(paint).toMatch(/^(none|var\(--cv-[gmkdo]\))$/);
    expect(svg.match(/var\(--cv-o\)/g)).toHaveLength(1);
  });
});

it("keeps every banner's 2:1 band inside its cover", () => {
  for (const [slug, y] of Object.entries(FOCUS)) {
    expect(slugs).toContain(slug);
    expect(y, slug).toBeGreaterThanOrEqual(300);
    expect(y, slug).toBeLessThanOrEqual(500);
  }
});

describe("noteIcon", () => {
  const icon = (
    section: Parameters<typeof noteIcon>[0]["section"],
    tags: string[],
    slug = "x",
  ) => noteIcon({ slug, section, tags });

  it("takes the first topic among the tags, the narrow one before the broad", () => {
    expect(icon("Techniques", ["git"])).toBe(GitBranch);
    expect(icon("Lessons", ["claude-code", "sandbox"])).toBe(Fence);
  });

  it("reads a glossary term from its slug", () => {
    expect(icon("Glossary", ["glossary"], "jwt")).toBe(KeyRound);
  });

  it("takes the note's own topic before its tags", () => {
    expect(icon("Techniques", ["ci-cd"], "persist-id-before-next-step")).toBe(
      Save,
    );
  });

  it("names only notes that exist, so a renamed note does not lose its icon", () => {
    const known = new Set(getNotes().map((n) => n.slug));
    const own = fs
      .readFileSync(path.join(process.cwd(), "src/lib/blog-art.ts"), "utf8")
      .match(/(?:\w+-){3,}\w+/g)!;
    expect(own.filter((slug) => !known.has(slug))).toEqual([]);
  });

  it("falls back to the section", () => {
    expect(icon("Lessons", ["unheard-of"])).toBe(ICONS[SECTION_ICON.Lessons]);
  });

  it("is the same in both editions", () => {
    const english = new Map(getNotes().map((n) => [n.slug, noteIcon(n)]));
    for (const note of getNotes({ locale: "zh-Hans" }))
      if (english.has(note.slug))
        expect(noteIcon(note), note.slug).toBe(english.get(note.slug));
  });
});

it("gives every kind its colours in the light and the dark theme", () => {
  const css = fs.readFileSync(path.join(blog, "blog-theme.css"), "utf8");
  for (const kind of Object.values(ART_KIND))
    for (const theme of [".blog-root", ".dark .blog-root"])
      expect(css, `${theme} ${kind}`).toMatch(
        new RegExp(`\\n${theme} \\[data-kind="${kind}"\\] \\{\\n  --cv-g: #`),
      );
});
