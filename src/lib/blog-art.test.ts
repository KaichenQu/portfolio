import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { ART } from "@/components/blog/art";
import { pickArt } from "./blog-art";
import { getNotes } from "./devlog";

const notes = getNotes();
// Dated, so a later note sync cannot fail the variety check.
const cases = notes.filter(
  (n) => n.section.endsWith("cases") && n.date! <= "2026-12-21",
);
const PINNED_NAMES = [
  "gate",
  "stages",
  "locks",
  "crates",
  "buoy",
  "desk",
  "lens",
  "redact",
  "rope",
];

describe("pickArt", () => {
  it("gives each hand-drawn case its own drawing and no other note", () => {
    const users = notes.filter((n) => PINNED_NAMES.includes(pickArt(n).name));
    expect(users.map((n) => pickArt(n).name).sort()).toEqual(
      [...PINNED_NAMES].sort(),
    );
  });

  it("picks the same art for both editions of a note", () => {
    const english = new Map(notes.map((n) => [n.slug, pickArt(n)]));
    for (const note of getNotes({ locale: "zh-Hans" }))
      if (english.has(note.slug))
        expect(pickArt(note), note.slug).toEqual(english.get(note.slug));
  });

  it("follows the subject in the tags, then the section", () => {
    expect(
      pickArt({ slug: "x", section: "Lessons", tags: ["hooks"] }).name,
    ).toBe("hook");
    expect(
      pickArt({ slug: "jwt", section: "Glossary", tags: ["glossary"] }).name,
    ).toBe("key");
    expect(
      pickArt({ slug: "x", section: "Cheatsheets", tags: ["cheatsheet"] }).name,
    ).toBe("cards");
    expect(
      pickArt({ slug: "x", section: "Maps", tags: ["moc", "git"] }).name,
    ).toBe("map");
  });

  it("varies the cases and never repeats a drawing three times running", () => {
    const names = cases.map((n) => pickArt(n).name);
    expect(new Set(names).size).toBeGreaterThanOrEqual(20);
    expect(
      names.filter((name, i) => name === names[i - 1] && name === names[i - 2]),
    ).toEqual([]);
  });
});

describe("art files", () => {
  const dir = path.join(process.cwd(), "src/components/blog/art");

  it.each(Object.keys(ART))(
    "%s is a themed drawing PostArt can reference",
    (name) => {
      const svg = fs.readFileSync(path.join(dir, `${name}.svg`), "utf8");
      expect(svg).toContain('id="art"');
      expect(svg).toContain('stroke="var(--blog-art-line)"');
      expect(svg).toMatch(/fill="var\(--blog-art-duck\)"[^>]* d="M/);
      expect(svg).toContain('fill="var(--art-patch,var(--art-hue))"');
      expect(svg).not.toMatch(/<text|<script|#[0-9a-f]{3,6}"/i);
    },
  );
});
