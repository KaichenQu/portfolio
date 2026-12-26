// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import {
  getBacklinks,
  getNote,
  getNotes,
  getTags,
  parseFrontmatter,
  renderNote,
  slugify,
} from "./devlog";

const DIR = path.join(__dirname, "__fixtures__", "devlog");
const DUP = path.join(__dirname, "__fixtures__", "devlog-dup");
const CASE = "2026-01-02-widget-cache-goes-stale";

const render = async (slug: string) =>
  renderNote(getNote(slug, { dir: DIR })!, { dir: DIR });

describe("parseFrontmatter", () => {
  it("reads flat keys, inline arrays and strips the block", () => {
    const { data, content } = parseFrontmatter(
      "---\ntype: case-debug\ntags: [a, b-c]\nlinks: [PR #1, PR #2]\n---\n# T\n",
    );
    expect(data).toEqual({
      type: "case-debug",
      tags: ["a", "b-c"],
      links: ["PR #1", "PR #2"],
    });
    expect(content).toBe("# T\n");
  });

  it("returns the source untouched without frontmatter", () => {
    expect(parseFrontmatter("# T\n")).toEqual({ data: {}, content: "# T\n" });
    expect(parseFrontmatter("----\n# T\n").data).toEqual({});
  });

  it.each([
    ["a BOM", "\uFEFF---\ntype: x\n---\n# T\n"],
    ["no lines", "---\n---\n# T\n"],
    ["only blank lines", "---\n\n  \n---\n# T\n"],
    ["a trailing space", "--- \ntype: x\n---\n# T\n"],
    ["no closing line", "---\ntype: x\n# T\n"],
    ["a line that is not key: value", "---\ntags:\n  - a\n---\n# T\n"],
  ])("throws with the file path on a block with %s", (_, src) => {
    expect(() => parseFrontmatter(src, "x/bad.md")).toThrow(
      "Malformed frontmatter in x/bad.md",
    );
  });

  it("names the note file when a note's block is malformed", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "devlog-fm-"));
    const bad = path.join(tmp, "Glossary", "bad.md");
    fs.mkdirSync(path.dirname(bad));
    fs.writeFileSync(bad, "---\ntype: x\n");
    try {
      expect(() => getNotes({ dir: tmp })).toThrow(
        `Malformed frontmatter in ${bad}`,
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("notes", () => {
  it("lowercases slugs and turns spaces into dashes", () => {
    expect(slugify("Retry budget")).toBe("retry-budget");
    expect(slugify("CI-CD")).toBe("ci-cd");
    expect(getNote("retry-budget", { dir: DIR })?.title).toBe("Retry budget");
  });

  it("maps fields and drops private frontmatter", () => {
    const note = getNote(CASE, { dir: DIR })!;
    expect(note).toMatchObject({
      title: "Widget cache goes stale",
      section: "Debug cases",
      type: "case-debug",
      date: "2026-01-02",
      tags: ["debug", "frontend", "cache"],
      status: "solved",
    });
    expect(note).not.toHaveProperty("project");
    expect(note).not.toHaveProperty("links", ["PR #1"]);
    expect(note.body).not.toMatch(/^# /m);
    expect(note.description).toBe(
      "The widget showed old data after a refresh; see Retry with backoff and entity tag for background. Replace <file> with the path.",
    );
  });

  it("caps the description at 160 characters on a word boundary", () => {
    const d = getNote("retry-with-backoff", { dir: DIR })!.description;
    expect(d.length).toBeLessThanOrEqual(160);
    expect(d.endsWith("…")).toBe(true);
    expect(d).not.toMatch(/\s…$/);
  });

  it("sorts newest first and lists tags with counts", () => {
    expect(
      getNotes({ dir: DIR })
        .slice(0, 2)
        .map((n) => n.slug),
    ).toEqual(["2026-02-10-splitting-the-queue", CASE]);
    expect(getTags({ dir: DIR })).toContainEqual({ tag: "cache", count: 2 });
  });

  it("builds backlinks from resolved wikilinks only", () => {
    expect(
      getBacklinks(CASE, { dir: DIR })
        .map((n) => n.slug)
        .sort(),
    ).toEqual(["2026-02-10-splitting-the-queue", "caching"]);
    expect(getNote("caching", { dir: DIR })!.links).toEqual([
      CASE,
      "retry-with-backoff",
    ]);
    expect(getNote(CASE, { dir: DIR })!.links).not.toContain("not-written-yet");
  });

  it("throws on duplicate slugs", () => {
    expect(() => getNotes({ dir: DUP })).toThrow(
      /Duplicate DevLog slug "gadget"/,
    );
  });

  it("returns nothing for a missing directory", () => {
    expect(getNotes({ dir: path.join(DIR, "missing") })).toEqual([]);
  });
});

describe("renderNote", () => {
  it("resolves wikilinks, aliases and unresolved targets", async () => {
    const { html } = await render(CASE);
    expect(html).toContain(
      '<a href="/blog/retry-with-backoff">Retry with backoff</a>',
    );
    expect((await render("caching")).html).toContain(
      `<a href="/blog/${CASE}">Widget cache goes stale</a>`,
    );
    expect(html).toContain('<a href="/blog/etag">entity tag</a>');
    expect(html).toContain("A missing link: not-written-yet.");
    expect(html).toContain('<td role="cell" data-label="Note">see <a href="/blog/etag">ETag</a></td>');
  });

  it("turns ==x== into <mark>, across inline code", async () => {
    const { html } = await render(CASE);
    expect(html).toContain(
      "<mark>The cache key ignored the <code>locale</code> field</mark>",
    );
  });

  it("leaves code blocks and inline code untouched", async () => {
    const { html } = await render(CASE);
    expect(html).toContain("<code>[[ETag]]</code>");
    expect(html).toContain("<code>==x==</code>");
    expect(html).toMatch(/\[\[ETag\]\] and ==not a highlight==/);
    expect(html).not.toContain("<mark>not a highlight</mark>");
  });

  it("escapes angle-bracket placeholders in prose", async () => {
    const { html } = await render(CASE);
    expect(html).toContain("Replace &#x3C;file> with the path.");
    expect(html).not.toContain("<file>");
  });

  it("rewrites diagram paths and wraps tables", async () => {
    const { html } = await render(CASE);
    expect(html).toContain(
      'src="/blog/diagrams/2026-01-02-widget-cache-goes-stale.flow.svg"',
    );
    expect(html).toContain(
      '<div class="table-wrap"><table role="table">',
    );
  });

  it("hands Mermaid source to the client untouched by Shiki", async () => {
    const { html, hasMermaid } = await render(CASE);
    expect(hasMermaid).toBe(true);
    expect(html).toContain(
      '<div class="mermaid">flowchart LR\n  A[client] -->|read| B[(cache)]</div>',
    );
    expect(html).not.toMatch(/<pre[^>]*>\s*<div class="mermaid">/);
    expect((await render("caching")).hasMermaid).toBe(false);
  });

  it("collects h2 and h3 for the table of contents and highlights code", async () => {
    const { html, toc } = await render(CASE);
    expect(toc).toEqual([
      { depth: 2, id: "root-cause", text: "Root cause" },
      { depth: 3, id: "fix-steps", text: "Fix steps" },
    ]);
    expect(html).toContain(
      'class="shiki shiki-themes github-light-high-contrast github-dark-default"',
    );
  });
});

describe("article markup", () => {
  const renderBody = async (body: string) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "devlog-markup-"));
    fs.mkdirSync(path.join(tmp, "Techniques"));
    fs.writeFileSync(path.join(tmp, "Techniques", "a.md"), `# A\n\n${body}\n`);
    fs.writeFileSync(path.join(tmp, "Techniques", "b.md"), "# Note B\n");
    try {
      return await renderNote(getNote("a", { dir: tmp })!, { dir: tmp });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  };

  it("keeps the opening paragraph whole in the body", async () => {
    const { html } = await renderBody("One `x.y` fails. Two.");
    expect(html).toBe("<p>One <code>x.y</code> fails. Two.</p>");
  });

  it("names each cell after its column, so a phone can stack the rows", async () => {
    const { html } = await renderBody(
      "| Path | Why |\n| --- | --- |\n| `src/components/blog/note-body.css` | styles |",
    );
    expect(html).toContain('<th role="columnheader">Why</th>');
    expect(html).toContain(
      '<td role="rowheader"><code>src/<wbr>components/<wbr>blog/<wbr>note-<wbr>body.<wbr>css</code></td>',
    );
    expect(html).toContain('<td role="cell" data-label="Why">styles</td>');
  });

  it("lets a line break before each code span in a cell", async () => {
    const { html } = await renderBody("| A |\n| --- |\n| `/a`、`/b` |");
    expect(html).toContain('<code>/a</code>、<wbr><code>/b</code>');
  });

  it("frames code blocks and diagrams so they can grow past the column", async () => {
    const { html } = await renderBody("```\nx\n```\n\n```mermaid\nflowchart LR\n```");
    expect(html).toContain('<div class="bleed"><figure class="code-block">');
    expect(html).toContain('<div class="bleed"><div class="mermaid">');
  });

  it("links a diagram to its full-size page and any other image to its file", async () => {
    const { html } = await renderBody(
      "![a](/blog/diagrams/zh/x.y.svg)\n\n![b](/blog/covers/z.webp)",
    );
    expect(html).toContain('href="/blog/figure/zh/x.y"');
    expect(html).toContain('href="/blog/covers/z.webp"');
  });

  it("labels code blocks, captions lone images and marks quotes", async () => {
    const { html } = await renderBody(
      "## Fix\n\n```python\nx = 1\n```\n\n```\nraw\n```\n\n![Flow of x](a.png)\n\n> Quote",
    );
    expect(html).toMatch(
      /<figure class="code-block"><figcaption><svg .*?<\/svg>Python<button type="button" class="code-copy" aria-label="Copy code">.*?<\/figcaption><pre class="shiki/,
    );
    expect(html).toMatch(
      /<figure class="code-block"><figcaption><svg .*?<\/svg>Text<button .*?<\/figcaption><pre class="shiki.*?raw/,
    );
    // The figure is a link to its file, so a scaled drawing can be read at full size.
    expect(html).toMatch(
      /<div class="figure-box"><a class="figure-zoom" href="a.png" target="_blank" rel="noopener" aria-label="Open full size: Flow of x"><img [^>]*alt="Flow of x"[^>]*><\/a><\/div><figcaption aria-hidden="true">Flow of x<\/figcaption>/,
    );
    expect(html).toContain(
      '<blockquote><svg class="note-icon" aria-hidden="true"><use href="#note-icon-quote">',
    );
  });

  it("puts an icon in a lesson part and none in a heading", async () => {
    const { html } = await renderBody("**Mistake**: one.\n\n**Root cause**: two.\n\n## Fix\n\nEnd.");
    expect(html).toContain('<h2 id="fix">Fix</h2>');
    expect(html).toMatch(/<section class="note-part"[^>]*><svg /);
  });

  it("shows the linked note's section in a Related list only", async () => {
    const { html } = await renderBody(
      "## Fix\n\n- [[b]]\n\n## Related\n\n- [[b]]\n- [[b]]: why",
    );
    expect(html).toContain('<ul>\n<li><a href="/blog/b">Note B</a></li>');
    expect(html).toMatch(
      /<ul class="note-rows">\s*<li><svg .*?#note-icon-wrench.*?<\/svg><a href="\/blog\/b">Note B<\/a><small>Technique<\/small><\/li>/,
    );
    expect(html).toMatch(/<\/svg><a href="\/blog\/b">Note B<\/a>: why<\/li>/);
  });

  it("gives each link of a joined Related item its own row, and names them", async () => {
    const { html, related } = await renderBody(
      "See [[a]].\n\n## Related\n\n- [[b]] · [[a]]",
    );
    expect(html.match(/<small>Technique<\/small>/g)).toHaveLength(2);
    expect(html).not.toContain("·");
    expect(related).toEqual(["b", "a"]);
  });

  it.each([
    ["$ ls\na", "Command"],
    ["  UPDATE t SET x = 1", "SQL"],
    ["[2026-07-07T13:33:12] start", "Output"],
    ["sqlalchemy.exc.TimeoutError: limit", "Output"],
    ["idle -> busy", "Text"],
  ])("labels the unmarked block %j %s", async (code, label) => {
    const { html } = await renderBody("```\n" + code + "\n```");
    expect(html).toContain(`</svg>${label}<button`);
  });

  it("starts a lesson part with a capital, inside a highlight too", async () => {
    const { html } = await renderBody(
      "Lead.\n\n**Root cause**: ==the build== broke.\n\n" +
        "**Rule going forward**: file-ownership splits.\n\n**Source**: macOS notes.",
    );
    expect(html).toContain("<p><mark>The build</mark> broke.</p>");
    expect(html).toContain("<p>File-ownership splits.</p>");
    expect(html).toContain("<p>macOS notes.</p>");
  });

  it("shows a wikilink in a code comment as its label", async () => {
    const { html } = await renderBody(
      "```bash\nrun # see [[b]]\n[[ -f x ]] && echo '[[b]]'\n```",
    );
    const text = html.replace(/<[^>]+>/g, "");
    expect(text).toContain("run # see Note B");
    expect(text).toContain("[[ -f x ]]");
    expect(text).toContain("[[b]]");
  });

  it("marks only the lists whose heading gives them a meaning", async () => {
    const { html } = await renderBody(
      "## Procedure\n\n1. a\n\n## Decision\n\n1. b\n\n## Out of scope\n\n- c\n\n## Fix\n\n- d",
    );
    expect(html).toMatch(/<ol class="note-steps">\s*<li>a/);
    expect(html).toMatch(/<ol>\s*<li>b/);
    expect(html).toMatch(
      /<ul class="note-marks note-marks-excluded">\s*<li><svg .*?<\/svg>c/,
    );
    expect(html).toMatch(/<ul>\s*<li>d/);
  });

  it("moves a label that only announces a quote into it", async () => {
    for (const [line, title] of [
      ["Example usage:", "Example usage"],
      ["用例：", "用例"],
    ]) {
      const { html } = await renderBody(`## Fix\n\n${line}\n\n> Quote`);
      expect(html).toMatch(
        new RegExp(`</svg><p class="quote-title">${title}</p>\\s*<p>Quote`),
      );
      expect(html).not.toContain(line);
    }
    const { html } = await renderBody("## Fix\n\nIt said:\n\n> Quote");
    expect(html).toContain("<p>It said:</p>");
  });

  it.each([
    ["Mistake", "Root cause", "Rule going forward", "Source", ":"],
    ["错误", "根因", "以后的规则", "来源", "："],
    ["踩坑", "根因", "后续规则", "来源", "："],
  ])(
    "splits a lesson that opens with %s into titled parts outside the contents",
    async (lead, cause, rule, source, colon) => {
      const { html, toc } = await renderBody(
        `**${lead}**${colon} One.\n\n**${cause}**${colon} \`x\` broke.\n\nMore.\n\n` +
          `**${rule}**${colon}\n- do y\n\n**${source}**${colon} [[b]]\n\n## Fix\n\nEnd.`,
      );
      expect(html).toMatch(/^<p>.*One\.<\/p>/);
      const parts = [
        ...html.matchAll(
          /<section class="note-part" data-part="(\w+)">[^]*?<\/section>/g,
        ),
      ];
      expect(parts.map((p) => p[1])).toEqual(["cause", "rule", "source"]);
      expect(parts[0][0]).toContain(
        `<h2>${cause}</h2><p><code>x</code> broke.</p>`,
      );
      expect(parts[0][0]).toContain("<p>More.</p>");
      expect(parts[1][0]).toMatch(new RegExp(`<h2>${rule}</h2>\\s*<ul>`));
      expect(parts[2][0]).not.toContain("End.");
      expect(toc.map((t) => t.text)).toEqual(["Fix"]);
    },
  );
});

describe("mosaic", () => {
  const S = (n: number) => "▒".repeat(n);
  const span = (n: number) =>
    `<span class="redacted" role="img" aria-label="redacted">${S(n)}</span>`;

  it("wraps redacted runs in prose, headings and code, and leaves Mermaid and plain text alone", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "devlog-mosaic-"));
    fs.mkdirSync(path.join(tmp, "Techniques"));
    fs.writeFileSync(
      path.join(tmp, "Techniques", "masked.md"),
      `# Title ${S(4)}\n\nProse ${S(4)} here and \`code ${S(8)}\`.\n\n## Step ${S(4)}\n\n` +
        `\`\`\`ts\nconst key = "${S(12)}";\n\`\`\`\n\n\`\`\`mermaid\nflowchart LR\n  A[${S(4)}]\n\`\`\`\n`,
    );
    try {
      const note = getNote("masked", { dir: tmp })!;
      const { html, toc } = await renderNote(note, { dir: tmp });

      expect(note.title).toBe(`Title ${S(4)}`);
      expect(note.description).toBe(`Prose ${S(4)} here and code ${S(8)}.`);
      expect(toc[0].text).toBe(`Step ${S(4)}`);
      expect(html).toContain(
        `<p>Prose ${span(4)} here and <code>code ${span(8)}</code>.</p>`,
      );
      expect(html).toMatch(new RegExp(`<h2 [^>]*>Step ${span(4)}</h2>`));
      expect(html).toMatch(
        new RegExp(
          `<pre class="shiki[^"]*"[^>]*>(?:(?!</pre>)[\\s\\S])*${span(12)}`,
        ),
      );
      expect(html).toContain(
        `<div class="mermaid">flowchart LR\n  A[${S(4)}]</div>`,
      );
      expect(html.match(/class="redacted"/g)).toHaveLength(4);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
