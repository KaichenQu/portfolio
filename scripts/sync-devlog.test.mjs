// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { assertClean, syncDevlog } from "./sync-devlog.mjs";
import { parseFrontmatter } from "../src/lib/devlog";

let tmp, src, notesDir, diagramsDir;

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const note = (extra = "", body = "Body.") =>
  `---\ntype: pattern\n${extra}---\n# Note\n\n${body}\n`;
const caseNote = (extra = "", body = "Body.") =>
  `---\ntype: case-debug\n${extra}---\n# Case\n\n${body}\n`;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "devlog-sync-"));
  src = path.join(tmp, "vault");
  notesDir = path.join(tmp, "out", "content");
  diagramsDir = path.join(tmp, "out", "diagrams");
  write(path.join(src, "Techniques", "kept.md"), note());
  write(
    path.join(src, "Cases", "Debug", "case.md"),
    caseNote("publish: true\n", "![flow](../../Diagrams/case.flow.svg)"),
  );
  write(path.join(src, "Maps", "plain.md"), "# No frontmatter\n");
  write(
    path.join(src, "Glossary", "hidden.md"),
    note("publish: false\n", "![x](../Diagrams/hidden.svg)"),
  );
  write(path.join(src, "Agents", "INDEX.md"), note());
  write(path.join(src, "Templates", "template.md"), note());
  write(path.join(src, "Techniques", "draft.drawio"), "<mxfile/>");
  write(path.join(src, "Diagrams", "case.flow.svg"), "<svg/>");
  write(path.join(src, "Diagrams", "hidden.svg"), "<svg/>");
  write(path.join(src, "Diagrams", "orphan.svg"), "<svg/>");
  write(path.join(src, "Diagrams", "case.flow.drawio"), "<mxfile/>");
  write(
    path.join(src, "_meta", "redactions.txt"),
    "# synthetic\nNOT-IN-ANY-NOTE\n",
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const tree = (dir) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
    .sort();

describe("syncDevlog", () => {
  it("copies published notes and only the SVGs they reference", () => {
    const counts = syncDevlog({ src, notesDir, diagramsDir });

    expect(tree(notesDir)).toEqual([
      path.join("Cases", "Debug", "case.md"),
      path.join("Maps", "plain.md"),
      path.join("Techniques", "kept.md"),
    ]);
    expect(tree(diagramsDir)).toEqual(["case.flow.svg"]);
    expect(counts).toEqual({
      notes: { copied: 3, skipped: 1, removed: 0 },
      chinese: {
        notes: { copied: 0, skipped: 0, removed: 0 },
        diagrams: { copied: 0, removed: 0 },
        reviewHeld: [],
        parityHeld: [],
      },
      heldForReview: 0,
      diagrams: { copied: 1, removed: 0 },
      redactions: {
        notes: 0,
        diagrams: 0,
        entityEncoded: 0,
        perPattern: { 2: 0 },
      },
      hidden: { lines: 0, links: 0, sections: 0 },
    });
    expect(console.log).toHaveBeenCalledWith(
      "notes: 3 copied, 1 skipped, 0 removed; diagrams: 1 copied, 0 removed",
    );
  });

  it("prunes a diagram once no published note references it", () => {
    syncDevlog({ src, notesDir, diagramsDir });
    write(
      path.join(src, "Cases", "Debug", "case.md"),
      caseNote("publish: true\n"),
    );

    expect(syncDevlog({ src, notesDir, diagramsDir }).diagrams).toEqual({
      copied: 0,
      removed: 1,
    });
    expect(tree(diagramsDir)).toEqual([]);
  });

  it("mirrors deletions and newly unpublished notes", () => {
    syncDevlog({ src, notesDir, diagramsDir });
    fs.rmSync(path.join(src, "Cases", "Debug", "case.md"));
    fs.rmSync(path.join(src, "Diagrams", "case.flow.svg"));
    write(path.join(src, "Techniques", "kept.md"), note("publish: false\n"));
    fs.rmSync(path.join(src, "Maps", "plain.md"));
    write(path.join(notesDir, "Maps", "stray.md"), note());

    const counts = syncDevlog({ src, notesDir, diagramsDir });

    expect(tree(notesDir)).toEqual([]);
    expect(tree(diagramsDir)).toEqual([]);
    expect(counts.notes).toEqual({ copied: 0, skipped: 2, removed: 4 });
    expect(counts.diagrams.removed).toBe(1);
  });

  it.each([
    ["a BOM", "\uFEFF---\npublish: false\n---\n# T\n"],
    ["an empty block", "---\n---\n# T\n"],
    ["only blank lines", "---\n\n---\n# T\n"],
    ["a trailing space", "--- \npublish: false\n---\n# T\n"],
    ["no closing line", "---\npublish: false\n# T\n"],
    ["a line that is not key: value", "---\npublish: false\n  - x\n---\n"],
  ])("fails before writing on frontmatter with %s", (_, text) => {
    const bad = path.join(src, "Glossary", "bad.md");
    write(bad, text);

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `Malformed frontmatter in ${bad}`,
    );
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it("aborts without touching the targets when the vault has no notes", () => {
    const empty = path.join(tmp, "elsewhere");
    write(path.join(empty, "Templates", "template.md"), note());
    syncDevlog({ src, notesDir, diagramsDir });

    const patternsFile = path.join(src, "_meta", "redactions.txt");
    expect(() =>
      syncDevlog({ src: empty, notesDir, diagramsDir, patternsFile }),
    ).toThrow(/No DevLog notes found/);
    expect(tree(notesDir)).toHaveLength(3);
    expect(tree(diagramsDir)).toEqual(["case.flow.svg"]);
  });

  it("masks a private term inside aliases like body text, and the site still parses them", () => {
    write(
      path.join(src, "Techniques", "kept.md"),
      note("aliases: [ask SECRET-HOST, 重启 SECRET-HOST]\n", "On SECRET-HOST."),
    );
    write(path.join(src, "_meta", "redactions.txt"), "SECRET-HOST\n");

    syncDevlog({ src, notesDir, diagramsDir });

    const out = fs.readFileSync(
      path.join(notesDir, "Techniques", "kept.md"),
      "utf8",
    );
    const mask = "▒".repeat(12);
    expect(out).toContain(`On ${mask}.`);
    expect(out).not.toContain("SECRET");
    expect(parseFrontmatter(out).data.aliases).toEqual([
      `ask ${mask}`,
      `重启 ${mask}`,
    ]);
  });

  it("fails when the vault is missing", () => {
    expect(() =>
      syncDevlog({ src: path.join(tmp, "nope"), notesDir, diagramsDir }),
    ).toThrow(/vault not found/);
  });
});

describe("redaction", () => {
  const S = "▒";
  const patterns = (...lines) =>
    write(path.join(src, "_meta", "redactions.txt"), lines.join("\n") + "\n");
  const read = (rel) => fs.readFileSync(path.join(notesDir, rel), "utf8");
  const kept = path.join("Techniques", "kept.md");
  const keptSrc = () => path.join(src, kept);

  it("masks literal and regex matches with a rounded, capped run", () => {
    patterns(
      "# comment",
      "",
      "Acme Corp",
      "/k-\\d+/i",
      "/(?<![\\w+\\/])tok(?![\\w+\\/])/",
      "/x{30}/",
    );
    write(
      path.join(src, "Techniques", "kept.md"),
      "---\ntype: pattern\nstatus: Acme Corp\n---\n# Acme Corp notes\n\n" +
        `K-12 and k-7, tok but not +tok or tok/, ${"x".repeat(30)}.\n`,
    );

    const { redactions } = syncDevlog({ src, notesDir, diagramsDir });

    expect(read(kept)).toBe(
      `---\ntype: pattern\nstatus: ${S.repeat(12)}\n---\n# ${S.repeat(12)} notes\n\n` +
        `${S.repeat(4)} and ${S.repeat(4)}, ${S.repeat(4)} but not +tok or tok/, ${S.repeat(24)}.\n`,
    );
    expect(redactions).toEqual({
      notes: 1,
      diagrams: 0,
      entityEncoded: 0,
      perPattern: { 3: 2, 4: 2, 5: 1, 6: 1 },
    });
    expect(console.log).toHaveBeenCalledWith(
      "redacted: 6 matches in 1 notes and 0 diagrams (0 entity-encoded in SVGs)",
    );
    expect(console.log).toHaveBeenCalledWith("pattern #4: 2");
  });

  it("matches a lookbehind entry on the text before an earlier entry masks its context", () => {
    patterns("Acme", "/(?<=Acme )Corp/");
    write(keptSrc(), note("", "Acme Corp"));

    const { redactions } = syncDevlog({ src, notesDir, diagramsDir });

    expect(read(kept)).toContain(`\n${S.repeat(4)} ${S.repeat(4)}\n`);
    expect(redactions.perPattern).toEqual({ 1: 1, 2: 1 });
  });

  it("masks two overlapping literals as one merged run", () => {
    patterns("Acme Co", "me Corp");
    write(keptSrc(), note("", "Acme Corp."));

    const { redactions } = syncDevlog({ src, notesDir, diagramsDir });

    expect(read(kept)).toContain(`\n${S.repeat(12)}.\n`);
    expect(redactions.perPattern).toEqual({ 1: 1, 2: 1 });
  });

  it("drops the private frontmatter keys and keeps the rest as written", () => {
    write(
      keptSrc(),
      "---\ntype: pattern\nproject: p\nlinks: [PR #1]\ntags:   [a, b]\nsource: s\ntriggers: [t]\n---\n# T\n",
    );
    write(path.join(src, "Maps", "plain.md"), "---\nproject: p\n---\n# M\n");

    syncDevlog({ src, notesDir, diagramsDir });

    expect(read(kept)).toBe("---\ntype: pattern\ntags:   [a, b]\n---\n# T\n");
    expect(read(path.join("Maps", "plain.md"))).toBe("# M\n");
  });

  it.each([
    ["is missing", null, /Redaction patterns not found/],
    ["has no entries", "# only a comment\n\n", /No redaction patterns/],
  ])("aborts when the patterns file %s", (_, text, error) => {
    const file = path.join(src, "_meta", "redactions.txt");
    if (text === null) fs.rmSync(file);
    else write(file, text);

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(error);
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it.each([
    ["a bad regex", "/secret(/", /^Invalid regex on line 2 of /],
    ["the y flag", "/secret/y", /^Line 2 of .* is not \/body\/flags/],
    ["an unknown flag", "/secret/x", /^Line 2 of .* is not \/body\/flags/],
    ["no closing slash", "/secret", /^Line 2 of .* is not \/body\/flags/],
    ["trailing whitespace", "secret ", /^Trailing whitespace on line 2 of /],
  ])("rejects %s, naming the line but not the entry", (_, entry, error) => {
    patterns("fine", entry);

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(error);
    expect(() => syncDevlog({ src, notesDir, diagramsDir })).not.toThrow(
      /secret/,
    );
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it("aborts without touching the targets when a pattern matches a file name", () => {
    syncDevlog({ src, notesDir, diagramsDir });
    const before = read(kept);
    write(keptSrc(), note("", "changed"));
    patterns("lain");

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `A redaction pattern matches the file name of ${path.join(src, "Maps", "plain.md")}`,
    );
    expect(read(kept)).toBe(before);
  });

  it("aborts when a pattern matches only the slug form of a file name", () => {
    write(path.join(src, "Techniques", "Two Words.md"), note());
    patterns("two-words");

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `A redaction pattern matches the file name of ${path.join(src, "Techniques", "Two Words.md")}`,
    );
  });

  it("aborts when a pattern matches a referenced diagram's file name", () => {
    patterns("/\\.flow$/");

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `A redaction pattern matches the file name of ${path.join(src, "Diagrams", "case.flow.svg")}`,
    );
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it.each([
    ["publish: False", 0],
    ['publish: "false"', 0],
    ["publish: 'TRUE'", 1],
  ])("reads %s", (line, copied) => {
    write(keptSrc(), note(`${line}\n`));

    syncDevlog({ src, notesDir, diagramsDir });

    expect(tree(notesDir).filter((f) => f === kept)).toHaveLength(copied);
  });

  it.each(["publish: no", "publish: 'false\"", "publish:"])(
    "throws naming the file on %s",
    (line) => {
      write(keptSrc(), note(`${line}\n`));

      expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
        `Invalid publish value in ${keptSrc()}`,
      );
      expect(fs.existsSync(notesDir)).toBe(false);
    },
  );

  it("aborts when a source note already contains the mask glyph", () => {
    write(keptSrc(), note("", `already ${S}`));

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `${path.join(src, "Techniques", "kept.md")} already contains ${S}`,
    );
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  const svg = (extra = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile&gt;Acme Corp&lt;/mxfile&gt;" width="10">` +
    `<switch><foreignObject width="5"><div>Acme Corp</div></foreignObject>` +
    `<image x="1" xlink:href="data:image/png;base64,QUJD"/></switch>` +
    `<switch><g/><text>Viewer does not support full SVG 1.1</text></switch>${extra}</svg>`;

  it("strips the embedded source and PNG label fallbacks, then masks the SVG", () => {
    patterns("Acme Corp");
    write(path.join(src, "Diagrams", "case.flow.svg"), svg());

    const { redactions } = syncDevlog({ src, notesDir, diagramsDir });

    expect(
      fs.readFileSync(path.join(diagramsDir, "case.flow.svg"), "utf8"),
    ).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" width="10">` +
        `<switch><foreignObject width="5"><div>${S.repeat(12)}</div></foreignObject></switch>` +
        `<switch><g/><text>Viewer does not support full SVG 1.1</text></switch></svg>`,
    );
    expect(redactions).toMatchObject({ diagrams: 1, perPattern: { 1: 1 } });
  });

  it("masks SVG labels whose match only shows once entities are decoded", () => {
    patterns("Acme & Co", "/Acme Corp/");
    write(
      path.join(src, "Diagrams", "case.flow.svg"),
      `<svg><foreignObject><div>Acme &amp; Co</div><div>&#65;cme&#x20;Corp</div></foreignObject>` +
        `<text>Acme &amp;amp; Co</text></svg>`,
    );

    const { redactions } = syncDevlog({ src, notesDir, diagramsDir });

    expect(
      fs.readFileSync(path.join(diagramsDir, "case.flow.svg"), "utf8"),
    ).toBe(
      `<svg><foreignObject><div>${S.repeat(12)}</div><div>${S.repeat(12)}</div></foreignObject>` +
        `<text>Acme &amp;amp; Co</text></svg>`,
    );
    expect(redactions).toMatchObject({
      entityEncoded: 2,
      perPattern: { 1: 1, 2: 1 },
    });
  });

  it("aborts naming the file and line when a pattern still matches the output", () => {
    // Masking `z` exposes a `q` the first entry's lookahead had excluded.
    patterns("/q(?!z)/", "z");
    write(keptSrc(), note("", "qz"));

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `Pattern on line 1 still matches ${path.join(notesDir, kept)} (raw view)`,
    );
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it("strips a spaced content attribute after a comment that mentions the root", () => {
    patterns("Acme Corp");
    write(
      path.join(src, "Diagrams", "case.flow.svg"),
      `<?xml version="1.0"?><!-- <svg content="x"> Acme Corp -->` +
        `<svg width="1" content = '&lt;mxfile/&gt;'><text>ok</text></svg>`,
    );

    syncDevlog({ src, notesDir, diagramsDir });

    expect(
      fs.readFileSync(path.join(diagramsDir, "case.flow.svg"), "utf8"),
    ).toBe(`<?xml version="1.0"?><svg width="1"><text>ok</text></svg>`);
  });

  it.each([
    `<image href="data:image/png;base64,QUJD"/>`,
    `<image href="DATA:IMAGE/PNG;base64,QUJD"/>`,
    `<style>@font-face{src:url(data:font/woff2;base64,QUJD)}</style>`,
  ])("aborts naming the SVG when a data: URI survives: %s", (extra) => {
    const file = path.join(src, "Diagrams", "case.flow.svg");
    write(file, svg(extra));

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `${file} still embeds a data: URI`,
    );
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it("mirrors only SVGs, even when a note points at other diagram files", () => {
    write(path.join(src, "Diagrams", "case.flow.html"), "<html/>");
    write(
      keptSrc(),
      note(
        "",
        "![a](../Diagrams/case.flow.html) ![b](../Diagrams/case.flow.drawio)",
      ),
    );

    syncDevlog({ src, notesDir, diagramsDir });

    expect(tree(diagramsDir)).toEqual(["case.flow.svg"]);
  });
});

describe("case review gate", () => {
  const S8 = "▒".repeat(8);
  const caseFile = (stem) => path.join(src, "Cases", "Design", `${stem}.md`);
  const map = () => path.join(src, "Maps", "plain.md");

  it("publishes a case only on publish: true and counts the ones with no publish line", () => {
    write(caseFile("unreviewed"), caseNote());
    // Filed outside Cases/, so only its type marks it as a case.
    write(
      path.join(src, "Techniques", "quoted.md"),
      `---\ntype: "Case-design"\n---\n# Q\n`,
    );
    write(caseFile("approved"), caseNote("publish: true\n"));
    write(caseFile("declined"), caseNote("publish: false\n"));
    write(
      path.join(src, "Glossary", "term.md"),
      `---\ntype: glossary\n---\n# T\n`,
    );

    const counts = syncDevlog({ src, notesDir, diagramsDir });

    expect(tree(notesDir)).toEqual([
      path.join("Cases", "Debug", "case.md"),
      path.join("Cases", "Design", "approved.md"),
      path.join("Glossary", "term.md"),
      path.join("Maps", "plain.md"),
      path.join("Techniques", "kept.md"),
    ]);
    expect(counts.notes).toEqual({ copied: 5, skipped: 4, removed: 0 });
    expect(counts.heldForReview).toBe(2);
    expect(console.log).toHaveBeenCalledWith("held for review: 2");
  });

  it("treats every note under Cases/ as a case, whatever its type says", () => {
    const debug = (stem) => path.join(src, "Cases", "Debug", `${stem}.md`);
    write(debug("untyped"), "# No frontmatter\n");
    write(debug("misspelt"), `---\ntype: case_debug\n---\n# M\n`);
    write(debug("untyped-ok"), `---\npublish: true\n---\n# U\n`);
    write(
      debug("misspelt-ok"),
      `---\ntype: case_debug\npublish: true\n---\n# M\n`,
    );

    const counts = syncDevlog({ src, notesDir, diagramsDir });

    expect(tree(path.join(notesDir, "Cases", "Debug"))).toEqual([
      "case.md",
      "misspelt-ok.md",
      "untyped-ok.md",
    ]);
    expect(counts.heldForReview).toBe(2);
  });

  it("hides links to an unreviewed case like links to an unpublished note", () => {
    write(caseFile("Open Case"), caseNote());
    write(
      map(),
      "# Map\n\n- [[Open Case]] summary\n- [[ETag]]\n\nSee [[open case|alias]].\n",
    );

    const { hidden } = syncDevlog({ src, notesDir, diagramsDir });

    expect(
      fs.readFileSync(path.join(notesDir, "Maps", "plain.md"), "utf8"),
    ).toBe(`# Map\n\n- [[ETag]]\n\nSee ${S8}.\n`);
    expect(hidden).toEqual({ lines: 1, links: 1, sections: 0 });
  });

  it("aborts when an output still names an unreviewed case", () => {
    write(caseFile("Open Case"), caseNote());
    write(map(), "# Map\n\nsee /blog/open-case here\n");

    expect(() => syncDevlog({ src, notesDir, diagramsDir })).toThrow(
      `${path.join(notesDir, "Maps", "plain.md")} still names a held-back note`,
    );
    expect(fs.existsSync(notesDir)).toBe(false);
  });
});

describe("held-back notes", () => {
  const S8 = "\u2592".repeat(8);
  const read = (rel) => fs.readFileSync(path.join(notesDir, rel), "utf8");
  const map = () => path.join(src, "Maps", "plain.md");
  const held = (stem) =>
    write(path.join(src, "Techniques", `${stem}.md`), note("publish: false\n"));

  it("drops list items that only link held-back notes and masks every other link", () => {
    held("Held Note");
    write(
      map(),
      "# Map\n\n- [[held note]] one-line summary\n  * [[Held Note|alias]] and [[held-note]]\n" +
        "3. [[Held Note]]\n- [[ETag]] beside [[Held Note|an alias]]\n- no links here\n\n" +
        "Prose with [[Held Note]] and [[Held Note|alias]].\n",
    );

    const { hidden } = syncDevlog({ src, notesDir, diagramsDir });

    expect(read(path.join("Maps", "plain.md"))).toBe(
      `# Map\n\n- [[ETag]] beside ${S8}\n- no links here\n\nProse with ${S8} and ${S8}.\n`,
    );
    expect(hidden).toEqual({ lines: 3, links: 3, sections: 0 });
    expect(console.log).toHaveBeenCalledWith(
      "held-back links: 3 list lines dropped, 3 links masked, 0 sections removed",
    );
  });

  const syncMap = (text) => {
    held("Held Note");
    write(map(), text);
    const { hidden } = syncDevlog({ src, notesDir, diagramsDir });
    return { out: read(path.join("Maps", "plain.md")), hidden };
  };

  it("removes a section the drop emptied, heading and intro included", () => {
    const { out, hidden } = syncMap(
      "# Map\n\n## Gone\n\nIntro sentence.\n\n- [[Held Note]] summary\n\n## Kept\n\n- [[ETag]]\n",
    );

    expect(out).toBe("# Map\n\n## Kept\n\n- [[ETag]]\n");
    expect(hidden).toEqual({ lines: 1, links: 0, sections: 1 });
  });

  it("keeps the page title and its text when the page's only list is dropped", () => {
    const { out, hidden } = syncMap(
      "# HMAC\n\nA keyed hash.\n\n- [[Held Note]]\n",
    );

    expect(out).toBe("# HMAC\n\nA keyed hash.\n\n");
    expect(hidden).toEqual({ lines: 1, links: 0, sections: 0 });
  });

  it("keeps a section with one surviving item, and its intro", () => {
    const { out, hidden } = syncMap(
      "# Map\n\n## Mixed\n\nIntro sentence.\n\n- [[Held Note]] summary\n- [[ETag]]\n",
    );

    expect(out).toBe("# Map\n\n## Mixed\n\nIntro sentence.\n\n- [[ETag]]\n");
    expect(hidden.sections).toBe(0);
  });

  it("keeps a section that never had list items", () => {
    const text =
      "# Map\n\n## Prose\n\nOnly prose.\n\n```\n# not a heading\n```\n\n## Links\n\n- [[ETag]]\n";
    const { out, hidden } = syncMap(text);

    expect(out).toBe(text);
    expect(hidden.sections).toBe(0);
  });

  it("removes only an emptied ### when its ## still has content elsewhere", () => {
    const { out, hidden } = syncMap(
      "# Map\n\n## Parent\n\n- [[ETag]]\n\n### Child\n\nIntro.\n\n- [[Held Note]]\n" +
        "  - [[held-note|alias]]\n\n### Sibling\n\nProse.\n\n## Next\n\nText.\n",
    );

    expect(out).toBe(
      "# Map\n\n## Parent\n\n- [[ETag]]\n\n### Sibling\n\nProse.\n\n## Next\n\nText.\n",
    );
    expect(hidden).toEqual({ lines: 2, links: 0, sections: 1 });
  });

  it.each([
    ["the stem in plain text", "see Held Note here"],
    ["the slug", "see /blog/held-note here"],
    ["the stem split by emphasis", "see Held **Note** here"],
  ])("aborts naming only the output file when it still shows %s", (_, body) => {
    held("Held Note");
    write(map(), `# Map\n\n${body}\n`);

    let error;
    try {
      syncDevlog({ src, notesDir, diagramsDir });
    } catch (e) {
      error = e;
    }
    expect(error?.message).toMatch(
      `${path.join(notesDir, "Maps", "plain.md")} still names a held-back note`,
    );
    expect(error.message.toLowerCase()).not.toContain("held note");
    expect(fs.existsSync(notesDir)).toBe(false);
  });
});

describe("assertClean", () => {
  const patterns = [{ line: 1, re: /Acme Corp/g }];
  const check = (text) => () => assertClean("out.md", text, patterns, []);

  it.each([
    ["a soft wrap", "Acme\nCorp"],
    ["emphasis markers", "Ac**me Corp**"],
    ["a <br/>", "Acme<br/>Corp"],
    ["&#160;", "Acme&#160;Corp"],
    ["a numeric entity inside the word", "Ac&#109;e Corp"],
    ["%20", "Acme%20Corp"],
    ["a <span> inside an SVG label", "<div>Ac<span>me</span> Corp</div>"],
  ])("aborts on a term split by %s", (_, text) => {
    expect(check(text)).toThrow(/^Pattern on line 1 still matches out\.md \(/);
  });

  it("passes text no view joins into a match", () => {
    expect(check("Acme Inc, Corp")).not.toThrow();
  });
});

describe("Chinese edition", () => {
  const rel = "Cases/Debug/case.md";
  const zhWrite = (rel, text) => write(path.join(src, "zh", rel), text);
  const zhRead = (dir, rel) => fs.readFileSync(path.join(dir, "zh", rel), "utf8");
  const sync = () => syncDevlog({ src, notesDir, diagramsDir });
  const patterns = (...lines) =>
    write(path.join(src, "_meta", "redactions.txt"), lines.join("\n") + "\n");
  const figure = (name) => `![图](../../Diagrams/${name}.svg)`;
  const shade = "▒".repeat(8);
  const figureRel = "case.flow.svg";

  it("requires an exact published English twin and honors the translation's opt-out", () => {
    zhWrite(rel, caseNote("", "有英文原文。"));
    zhWrite("Techniques/kept.md", note("publish: 'FALSE'\n"));
    zhWrite("Glossary/hidden.md", note("publish: true\n"));
    zhWrite("Glossary/plain.md", note());
    zhWrite("Cases/Debug/for-review.md", caseNote("publish: true\n"));
    write(path.join(src, "Cases/Debug/for-review.md"), caseNote());
    zhWrite("Agents/INDEX.md", note());

    const { chinese, notes } = sync();
    expect(tree(path.join(notesDir, "zh"))).toEqual([rel]);
    expect(notes).toEqual({ copied: 3, skipped: 2, removed: 0 });
    expect(chinese).toMatchObject({
      notes: { copied: 1, skipped: 4, removed: 0 },
      parityHeld: [],
    });
    expect(console.log).toHaveBeenCalledWith(
      "Chinese notes: 1 copied, 4 skipped, 0 removed; Chinese diagrams: 0 copied, 0 removed",
    );
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toMatch(
      /hidden\.md|plain\.md|for-review\.md|INDEX\.md/,
    );
  });

  it("requires parity for every pattern and counts only publishable frontmatter and body", () => {
    patterns("Orchid", "/Quartz/i");
    write(path.join(src, "Techniques/kept.md"), note("status: Orchid\n", "Orchid and Quartz."));
    zhWrite("Techniques/kept.md", note("publish: true\nproject: Orchid\n", "Orchid 与 quartz、QUARTZ。"));

    const { chinese } = sync();
    expect(chinese.parityHeld).toEqual(["Techniques/kept.md"]);
    expect(fs.existsSync(path.join(notesDir, "zh"))).toBe(false);
    expect(console.log).toHaveBeenCalledWith("Chinese held for redaction parity: 1");
    expect(console.log).toHaveBeenCalledWith("  Techniques/kept.md");
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toMatch(/Orchid|Quartz/i);

    zhWrite("Techniques/kept.md", note("publish: true\nproject: Orchid\nstatus: Orchid\n", "Orchid 与 quartz。"));
    expect(sync().chinese.parityHeld).toEqual([]);
    expect(zhRead(notesDir, "Techniques/kept.md")).toBe(
      `---\ntype: pattern\npublish: true\nstatus: ${shade}\n---\n# Note\n\n${shade} 与 ${shade}。\n`,
    );
  });

  it("compares each referenced figure independently, including encoded labels", () => {
    patterns("Orchid", "Jade");
    write(path.join(src, "Diagrams", figureRel), "<svg><text>&#79;rchid Jade</text></svg>");
    zhWrite(rel, caseNote("publish: true\n", `${figure("case.flow")} ${figure("extra")}. Orchid Jade`));
    zhWrite("Diagrams/extra.svg", "<svg><text>Orchid Jade Orchid Jade</text></svg>");
    expect(sync().chinese.parityHeld).toEqual([rel]);

    zhWrite("Diagrams/case.flow.svg", "<svg><text>&#79;rchid Orchid</text></svg>");
    expect(sync().chinese.parityHeld).toEqual([rel]);

    zhWrite(
      "Diagrams/case.flow.svg",
      '<!-- Jade --><svg content="Orchid"><switch><foreignObject><div>&#79;rchid Jade</div></foreignObject>' +
        '<image href="data:image/png;base64,QUJD"/></switch></svg>',
    );
    zhWrite("Diagrams/orphan.svg", "<svg/>");

    const { chinese } = sync();
    expect(chinese.parityHeld).toEqual([]);
    expect(tree(path.join(diagramsDir, "zh"))).toEqual([figureRel, "extra.svg"]);
    expect(zhRead(diagramsDir, figureRel)).toBe(
      `<svg><switch><foreignObject><div>${shade} ▒▒▒▒</div></foreignObject></switch></svg>`,
    );
    expect(fs.readFileSync(path.join(diagramsDir, figureRel), "utf8")).toBe(
      `<svg><text>${shade} ▒▒▒▒</text></svg>`,
    );
  });

  it("checks an extra localized figure against a same-name English source", () => {
    patterns("Orchid");
    write(path.join(src, "Diagrams/extra.svg"), "<svg><text>Orchid</text></svg>");
    zhWrite(rel, caseNote("", figure("extra")));
    zhWrite("Diagrams/extra.svg", "<svg><text>兰花</text></svg>");

    expect(sync().chinese.parityHeld).toEqual([rel]);
    expect(tree(diagramsDir)).toEqual([figureRel]);
    expect(fs.existsSync(path.join(notesDir, "zh"))).toBe(false);
  });

  it("hides path links to held notes while retaining links that can fall back to English", () => {
    patterns("Orchid");
    write(path.join(src, "Techniques/kept.md"), note("", "Orchid."));
    write(path.join(src, "Glossary/english-only.md"), note());
    write(path.join(src, "Cases/Debug/review-case.md"), caseNote());
    zhWrite("Techniques/kept.md", note("", "缺少词语。"));
    zhWrite("Glossary/no-twin.md", note());
    zhWrite("Maps/plain.md", "# 地图\n\n## 私有条目\n\n" +
      "- [[zh/Glossary/hidden|hidden]]\n- [[zh/Cases/Debug/review-case|review-case]]\n" +
      "- [[zh/Glossary/no-twin|no-twin]]\n\n## 公开条目\n\n" +
      "- [[zh/Glossary/english-only|english-only]]\n\n" +
      "参见 [[zh/Techniques/kept|kept]] 和 [[zh/Glossary/hidden|hidden]]。文件 review-case。\n");

    sync();
    expect(zhRead(notesDir, "Maps/plain.md")).toBe(
      "# 地图\n\n## 公开条目\n\n- [[zh/Glossary/english-only|english-only]]\n\n" +
      `参见 [[zh/Techniques/kept|kept]] 和 ${shade}。文件 ${shade}。\n`,
    );
    expect(console.log).toHaveBeenCalledWith(
      "Chinese held-back links: 3 list lines dropped, 1 links masked, 1 sections removed",
    );
  });

  it("retains links to public English twins when translations are opted out, under review or held for parity", () => {
    patterns("Orchid");
    write(path.join(src, "Glossary/fountain.md"), note());
    write(path.join(src, "Glossary/bell.md"), note("", "Orchid."));
    write(path.join(src, "Techniques/kept.md"), note("", "Orchid."));
    zhWrite("Glossary/fountain.md", note("publish: false\n"));
    zhWrite("Glossary/bell.md", note("", "兰花。"));
    zhWrite("Techniques/kept.md", note("publish: true\n", "缺少词语。"));
    const map = "# 地图\n\n" +
      "- [[zh/Glossary/fountain|fountain]]\n" +
      "- [[zh/Glossary/bell|bell]]\n" +
      "- [[zh/Techniques/kept|kept]]\n";
    zhWrite("Maps/plain.md", map);

    expect(sync().chinese).toMatchObject({
      reviewHeld: ["Glossary/bell.md"],
      parityHeld: ["Techniques/kept.md"],
    });
    expect(zhRead(notesDir, "Maps/plain.md")).toBe(map);
    expect(tree(path.join(notesDir, "zh"))).toEqual(["Maps/plain.md"]);
  });

  it("requires review even when the translated name and its original preserve parity", () => {
    const rel = "Techniques/kept.md";
    patterns("Orchid");
    write(path.join(src, rel), note("", "Orchid was rolled out."));
    zhWrite(rel, note("", "奥奇德（Orchid）上线。"));

    expect(sync().chinese).toMatchObject({ reviewHeld: [rel], parityHeld: [] });
    expect(console.log).toHaveBeenCalledWith("Chinese held for review: 1");
    expect(console.log).toHaveBeenCalledWith(`  ${rel}`);
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toMatch(/Orchid|奥奇德/);
    expect(fs.existsSync(path.join(notesDir, "zh"))).toBe(false);

    zhWrite(rel, note("publish: 'TRUE'\n", "奥奇德（Orchid）上线。"));
    expect(sync().chinese).toMatchObject({ reviewHeld: [], parityHeld: [] });
    expect(zhRead(notesDir, rel)).toContain(`奥奇德（${shade}）上线。`);
  });

  it("requires review when the English match is only in a figure and still enforces figure parity", () => {
    patterns("Orchid");
    write(path.join(src, "Diagrams", figureRel), "<svg><text>&#79;rchid</text></svg>");
    zhWrite(rel, caseNote("", figure("case.flow")));
    zhWrite("Diagrams/case.flow.svg", "<svg><text>Orchid</text></svg>");
    expect(sync().chinese).toMatchObject({ reviewHeld: [rel], parityHeld: [] });

    zhWrite(rel, caseNote("publish: true\n", figure("case.flow")));
    zhWrite("Diagrams/case.flow.svg", "<svg><text>兰花</text></svg>");
    expect(sync().chinese).toMatchObject({ reviewHeld: [], parityHeld: [rel] });
  });

  it.each([
    "zh/Glossary/hidden#时间线",
    "zh/Glossary/hidden.md",
    "zh/Glossary/hidden.md^block",
    "zh/Glossary/hidden\\",
    "Glossary/Hidden",
    "hidden",
  ])("removes the whole held wikilink with target %s in both editions", (target) => {
    const rel = "Maps/plain.md";
    const body = `- [[${target}|Alias in list]]\n- Keep this line\n\n| [[${target}|Alias in table]] | column |\n`;
    write(path.join(src, rel), "# Map\n\n" + body);
    zhWrite(rel, "# 地图\n\n" + body);

    sync();
    expect(fs.readFileSync(path.join(notesDir, rel), "utf8")).toBe(`# Map\n\n- Keep this line\n\n| ${shade} | column |\n`);
    expect(zhRead(notesDir, rel)).toBe(`# 地图\n\n- Keep this line\n\n| ${shade} | column |\n`);
  });

  it.each([
    "[[hi%64den|private alias]]",
    "[[hidden.md|]]",
    "[[Techniques/kept|hidden]]",
    "&#91;[hidden|private alias]]",
  ])("aborts when a residual wikilink still names a held note: %s", (link) => {
    zhWrite("Maps/plain.md", `# 地图\n\n参见 ${link}。\n`);
    expect(sync).toThrow(/still names a held-back note/);
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it.each(["`hidden`", "~~~text\nhidden\n~~~", "    hidden"])(
    "fails closed on a literal held name inside code: %s",
    (text) => {
      zhWrite("Maps/plain.md", `# 地图\n\n${text}\n`);
      expect(sync).toThrow(/still names a held-back note/);
      expect(fs.existsSync(notesDir)).toBe(false);
    },
  );

  it("masks only complete prose mentions and ignores Chinese drafts with a public English slug", () => {
    write(path.join(src, "Techniques/retry-budget.md"), note());
    write(path.join(src, "Techniques/fountain.md"), note());
    zhWrite("Glossary/retry.md", note());
    zhWrite("Glossary/Fountain.md", note());
    zhWrite("Maps/plain.md", "# 地图\n\n" +
      "见 [[zh/Techniques/retry-budget|retry-budget]] 和 [[zh/Techniques/fountain|fountain]]。\n" +
      "retry-budget、retries、fountain 和 /notes/retry.md。\n");

    sync();
    expect(zhRead(notesDir, "Maps/plain.md")).toBe("# 地图\n\n" +
      "见 [[zh/Techniques/retry-budget|retry-budget]] 和 [[zh/Techniques/fountain|fountain]]。\n" +
      `retry-budget、retries、fountain 和 /notes/${shade}.md。\n`);
  });

  it.each(["missing", "empty"])("keeps both mirrors when the Chinese source is %s", (state) => {
    zhWrite(rel, caseNote("", figure("case.flow")));
    zhWrite("Diagrams/case.flow.svg", "<svg>中文</svg>");
    sync();
    if (state === "missing") fs.rmSync(path.join(src, "zh"), { recursive: true });
    else fs.rmSync(path.join(src, "zh", rel));
    write(path.join(src, "Techniques/kept.md"), note("", "English changed."));

    expect(sync).toThrow(/No Chinese DevLog notes found/);
    expect(fs.readFileSync(path.join(notesDir, "Techniques/kept.md"), "utf8")).toBe(note());
    expect(zhRead(notesDir, rel)).toBe(caseNote("", figure("case.flow")));
    expect(zhRead(diagramsDir, figureRel)).toBe("<svg>中文</svg>");
  });

  it.each(["Techniques/Zh.md", "zh/Techniques/ZH.md"])("rejects the reserved slug at %s", (file) => {
    write(path.join(src, file), note());

    expect(sync).toThrow(/Reserved DevLog slug "zh"/);
    expect(fs.existsSync(notesDir)).toBe(false);
  });

  it.each([
    ["Techniques/link.md", "file"],
    ["zh/Techniques/kept.md", "file"],
    ["Diagrams/link.svg", "file"],
    ["zh/Diagrams/link.svg", "file"],
    ["Cases", "dir"],
    ["zh/Cases", "dir"],
    ["Diagrams", "dir"],
    ["zh/Diagrams", "dir"],
    ["zh", "dir"],
  ])("rejects a symlink at %s before writing", (rel, type) => {
    const outside = path.join(tmp, "outside");
    write(path.join(outside, "file"), "---\ninvalid\n---\n");
    const link = path.join(src, rel);
    fs.rmSync(link, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(path.join(outside, type === "file" ? "file" : ""), link, type);

    expect(sync).toThrow(/Symbolic link at/);
    expect(fs.existsSync(notesDir)).toBe(false);
    expect(fs.existsSync(diagramsDir)).toBe(false);
  });

  it("writes nothing in either mirror after an English SVG fails validation", () => {
    zhWrite(rel, caseNote("", figure("case.flow")));
    zhWrite("Diagrams/case.flow.svg", "<svg>原图</svg>");
    sync();
    zhWrite(rel, caseNote("", "中文改动。"));
    zhWrite("Diagrams/case.flow.svg", "<svg>新图</svg>");
    write(path.join(src, "Techniques/kept.md"), note("", "English changed."));
    write(path.join(src, "Diagrams", figureRel), '<svg><image href="data:image/png;base64,QUJD"/></svg>');

    expect(sync).toThrow(/still embeds a data: URI/);
    expect(fs.readFileSync(path.join(notesDir, "Techniques/kept.md"), "utf8")).toBe(note());
    expect(fs.readFileSync(path.join(diagramsDir, figureRel), "utf8")).toBe("<svg/>");
    expect(zhRead(notesDir, rel)).toBe(caseNote("", figure("case.flow")));
    expect(zhRead(diagramsDir, figureRel)).toBe("<svg>原图</svg>");
  });

  it("prunes stale files in each edition and removes a translation whose twin stops publishing", () => {
    zhWrite(rel, caseNote("", figure("case.flow")));
    zhWrite("Diagrams/case.flow.svg", "<svg>中文</svg>");
    sync();
    write(path.join(notesDir, "Techniques/stale.md"), note());
    write(path.join(notesDir, "zh", "Techniques/stale.md"), note());
    write(path.join(diagramsDir, "stale.svg"), "<svg/>");
    write(path.join(diagramsDir, "zh", "stale.svg"), "<svg/>");

    const counts = sync();
    expect(counts.notes.removed).toBe(1);
    expect(counts.diagrams.removed).toBe(1);
    expect(counts.chinese.notes.removed).toBe(1);
    expect(counts.chinese.diagrams.removed).toBe(1);
    expect(tree(diagramsDir)).toEqual([figureRel, `zh/${figureRel}`]);

    write(path.join(src, rel), caseNote("publish: false\n"));
    expect(sync().chinese).toMatchObject({
      notes: { copied: 0, skipped: 1, removed: 1 },
      diagrams: { copied: 0, removed: 1 },
    });
    expect(tree(notesDir)).toEqual(["Maps/plain.md", "Techniques/kept.md"]);
    expect(tree(diagramsDir)).toEqual([]);
  });

  it.each([
    ["malformed frontmatter", rel, "---\nvalue\n---\n", /Malformed frontmatter/],
    ["invalid publish value", rel, caseNote("publish: later\n"), /Invalid publish value/],
    ["a pre-existing note mask", rel, caseNote("", "已经▒"), /already contains/],
    ["a pre-existing diagram mask", `Diagrams/${figureRel}`, "<svg>▒</svg>", /already contains/],
    ["a data URI", `Diagrams/${figureRel}`, '<svg><image href="data:image/png;base64,QUJD"/></svg>', /still embeds a data: URI/],
    ["a split pattern in a note", rel, caseNote("", "Or**chid**"), /Pattern on line 1 still matches/],
    ["a split pattern in an SVG", `Diagrams/${figureRel}`, "<svg><text>Or<tspan>chid</tspan></text></svg>", /Pattern on line 1 still matches/],
    ["an encoded held name", "Maps/plain.md", "# 目录\n\n参见 hi%64den。\n", /still names a held-back note/],
  ])("fails before writing either edition for %s", (_, file, text, error) => {
    sync();
    patterns("Orchid");
    write(path.join(src, "Techniques/kept.md"), note("", "changed"));
    zhWrite(rel, caseNote("", figure("case.flow")));
    zhWrite(file, text);

    expect(sync).toThrow(error);
    expect(fs.readFileSync(path.join(notesDir, "Techniques/kept.md"), "utf8")).toBe(note());
    expect(tree(notesDir)).toEqual([rel, "Maps/plain.md", "Techniques/kept.md"]);
    expect(tree(diagramsDir)).toEqual([figureRel]);
  });

  it("checks a name that occurs only on a Chinese diagram", () => {
    patterns("Orchid");
    zhWrite(rel, caseNote("", figure("Orchid")));
    zhWrite("Diagrams/Orchid.svg", "<svg/>");

    expect(sync).toThrow(/A redaction pattern matches the file name/);
    expect(fs.existsSync(notesDir)).toBe(false);
    expect(fs.existsSync(diagramsDir)).toBe(false);
  });
});
