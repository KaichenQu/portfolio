// Server-only: reads the synced DevLog notes from disk and renders them.
import fs from "fs";
import path from "path";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypeShiki from "@shikijs/rehype";
import rehypeStringify from "rehype-stringify";
import { visit, SKIP, EXIT } from "unist-util-visit";
import type {
  Root as MdRoot,
  RootContent,
  PhrasingContent,
  Paragraph,
  Parent,
} from "mdast";
import type { Root as HastRoot, Element, ElementContent } from "hast";
import { REDACTED_RUN } from "@/components/blog/mosaic";
import {
  blogPath,
  kindLabel,
  redactedLabel,
  type BlogLocale,
} from "./blog-locale";
import { headingIcon, iconId, SECTION_ICON, type NoteIcon } from "./note-icons";
import coverManifest from "../../scripts/blog-covers/manifest.json";

export const DEVLOG_DIR = path.join(process.cwd(), "content", "devlog");
export const DIAGRAMS_DIR = path.join(
  process.cwd(),
  "public",
  "blog",
  "diagrams",
);
/** Localized 1200 x 800 illustrations, with Chinese covers under zh/. */
export const COVERS_DIR = path.join(process.cwd(), "public", "blog", "covers");
const coverHeadlines = new Map(
  coverManifest.map(({ slug, headline }) => [slug, headline]),
);

// Explorer order; the key is the note's folder relative to the content root.
export const SECTIONS = [
  ["Maps", "Maps"],
  ["Cases/Debug", "Debug cases"],
  ["Cases/Design", "Design cases"],
  ["Techniques", "Techniques"],
  ["Agents", "Lessons"],
  ["Cheatsheets", "Cheatsheets"],
  ["Glossary", "Glossary"],
] as const;

export type Section = (typeof SECTIONS)[number][1];

export type Note = {
  slug: string;
  title: string;
  section: Section;
  type?: string;
  date?: string;
  tags: string[];
  /** Recall phrases in this edition's language: searched, and shown only as a matched snippet. */
  aliases: string[];
  status?: string;
  description: string;
  /** The first paragraph's first highlight, else its first sentence, as plain text. */
  summary: string;
  readingMinutes: number;
  /** Resolved slugs of the notes this one links to, deduplicated. */
  links: string[];
  /** Markdown body with frontmatter and the title heading removed. */
  body: string;
  /** The note's illustration when one is on disk, else its first synced diagram. */
  cover?: {
    kind: "art" | "diagram";
    src: string;
    width: number;
    height: number;
    alt?: string;
  };
};

export type TocEntry = { depth: 2 | 3; id: string; text: string };

export function slugify(stem: string): string {
  return stem.trim().toLowerCase().replace(/\s+/g, "-");
}

// Same shapes as the publish check in scripts/sync-devlog.mjs; keep the two in step.
const FM_OPEN = /^\uFEFF?---[ \t]*\r?(?:\n|$)/;
const FM_BLOCK = /^---\r?\n(?:([\s\S]*?)\r?\n)?---\r?(?:\n|$)/;

/**
 * Flat `key: value` frontmatter with inline `[a, b]` arrays. A file that opens
 * with `---` but has no well-formed block (BOM, trailing space, unclosed,
 * empty, a line that is not `key: value`) throws instead of rendering as body.
 */
export function parseFrontmatter(
  src: string,
  file = "<input>",
): {
  data: Record<string, string | string[]>;
  content: string;
} {
  if (!FM_OPEN.test(src)) return { data: {}, content: src };
  const m = FM_BLOCK.exec(src);
  const bad = new Error(`Malformed frontmatter in ${file}`);
  if (!m || !m[1]?.trim()) throw bad;
  const data: Record<string, string | string[]> = {};
  for (const line of (m[1] ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) throw bad;
    const raw = kv[2].trim();
    data[kv[1]] = /^\[.*\]$/.test(raw)
      ? raw
          .slice(1, -1)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : raw;
  }
  return { data, content: src.slice(m[0].length) };
}

const WIKILINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
const linkStem = (target: string) =>
  path.posix.basename(
    target
      .trim()
      .replace(/\\$/, "")
      .split(/[#^]/, 1)[0]
      .trim()
      .replace(/\.md$/i, ""),
  );

// A private-use character stands in for `=` inside inline code, so `a == b`
// never reads as a highlight marker; built from its code point so it stays visible here.
const CODE_EQ = String.fromCharCode(0xe000);

function plain(node: unknown, guardCode = false): string {
  const n = node as { type?: string; value?: string; children?: unknown[] };
  if (typeof n.value === "string")
    return guardCode && n.type === "inlineCode"
      ? CODE_EDGE + n.value.replace(/=/g, CODE_EQ) + CODE_EDGE
      : n.value;
  return (n.children ?? []).map((c) => plain(c, guardCode)).join("");
}

// Around inline code in a summary's source, so its parentheses are told from the prose's.
const CODE_EDGE = String.fromCharCode(0xe001);

const HIGHLIGHT = /==(\S(?:.*?\S)?)==/;
// A sentence ends at . ! ? before a space or the end, or at a CJK full stop.
const SENTENCE = /^.+?(?:[.!?](?=\s|$)|[。！？])/;

// Inline code, or an aside in parentheses that holds a digit, `#`, `/` or inline code.
const CODE_RUN = `${CODE_EDGE}[^${CODE_EDGE}]*${CODE_EDGE}`;
const RAW_ASIDE = new RegExp(
  `${CODE_RUN}|\\s*[(（](?=[^()（）]*[\\d#/${CODE_EDGE}])(?:${CODE_RUN}|[^()（）])*[)）]`,
  "g",
);

const ASIDE_CUT = String.fromCharCode(0xe002);
const ASIDE_GAP = new RegExp(
  `(\\w)${ASIDE_CUT}(?=\\p{Script=Han})|(\\p{Script=Han})${ASIDE_CUT}(?=\\w)`,
  "gu",
);

/** The first highlight (the notebook marks its conclusion that way), else the first sentence. */
function summarize(para: string, locale: BlogLocale): string {
  const text = HIGHLIGHT.exec(para)?.[1] ?? SENTENCE.exec(para)?.[0] ?? para;
  const line = text
    .replace(/==/g, "")
    .replace(RAW_ASIDE, (m) => (m[0] === CODE_EDGE ? m : ASIDE_CUT))
    .replaceAll(CODE_EDGE, "")
    // Full-width brackets also stood in for the space between Latin and Chinese.
    .replace(ASIDE_GAP, "$1$2 ")
    .replaceAll(ASIDE_CUT, "")
    .replaceAll(CODE_EQ, "=")
    .trim();
  if (line.length <= 180) return line;
  // A clause that fills at least half the space ends better than a cut mid-phrase.
  const clause = /^[^]{90,178}(?=[,;]\s|[，；])/u.exec(line)?.[0];
  return clause ? clause + "…" : truncate(line, 180, locale);
}

/** The first letter in upper case, unless the word is a name such as macOS. */
const capitalize = (s: string, locale: BlogLocale) =>
  locale === "en"
    ? s.replace(/^[a-z](?=[a-z]*(?![\w.]))/, (c) => c.toUpperCase())
    : s;

const COLON = /^\s*[:：]\s*/;
// The labels the lesson and glossary templates put in their opening paragraph.
const LEAD_LABEL =
  /^(Mistake|Full name|Chinese|Category|错误|踩坑|全称|中文|类别)$/;

/** Takes the template's labels out of an opening paragraph; `between` parts what a second one led. */
function dropLeadLabels(
  para: Paragraph,
  locale: BlogLocale,
  between: PhrasingContent,
) {
  const kids: PhrasingContent[] = [];
  para.children.forEach((kid, i) => {
    const next = para.children[i + 1];
    if (
      kid.type !== "strong" ||
      !LEAD_LABEL.test(plain(kid)) ||
      next?.type !== "text" ||
      !COLON.test(next.value)
    )
      return void kids.push(kid);
    next.value = next.value.replace(COLON, "");
    const last = kids.at(-1);
    if (plain(kid) === "Mistake") next.value = capitalize(next.value, locale);
    if (last) {
      if (last.type === "text") last.value = last.value.trimEnd();
      kids.push(between);
    }
  });
  if (kids[0]?.type === "text")
    kids[0].value = kids[0].value.replace(/^(==)?结论[:：]\s*/, "$1");
  para.children = kids;
}

const parser = unified().use(remarkParse).use(remarkGfm);

/** Undefined for ordinary images, null for an unavailable Chinese vault figure. */
function diagramAsset(url: string, locale: BlogLocale, diagrams: string) {
  const m = /(?:^|\/)Diagrams\/([^/]+\.svg)$/.exec(url);
  if (!m) return undefined;
  const name = m[1];
  if (locale === "zh-Hans") {
    const file = path.join(diagrams, "zh", name);
    if (fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return { file, src: `/blog/diagrams/zh/${name}` };
  }
  const file = path.join(diagrams, name);
  return locale === "en" ||
    fs.statSync(file, { throwIfNoEntry: false })?.isFile()
    ? { file, src: `/blog/diagrams/${name}` }
    : null;
}

/** Root `width` and `height` (`617px` → 617), else the `viewBox` size. */
function svgSize(svg: string): { width: number; height: number } | undefined {
  const root = /<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
  const attr = (k: string) =>
    Number(
      new RegExp(`\\s${k}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`).exec(
        root,
      )?.[1],
    );
  const [width, height] = [attr("width"), attr("height")];
  if (width > 0 && height > 0)
    return { width: Math.round(width), height: Math.round(height) };
  const box = /\sviewBox\s*=\s*["']([^"']*)["']/
    .exec(root)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return box && box[2] > 0 && box[3] > 0
    ? { width: Math.round(box[2]), height: Math.round(box[3]) }
    : undefined;
}

function readNote(
  file: string,
  rel: string,
  section: Section,
  diagrams: string,
  covers: string,
  locale: BlogLocale,
): Note {
  const { data, content } = parseFrontmatter(
    fs.readFileSync(file, "utf8"),
    file,
  );
  const tree = parser.parse(content);
  const h1 = tree.children.findIndex(
    (n) => n.type === "heading" && n.depth === 1,
  );
  const stem = path.basename(rel, ".md");
  let title = stem;
  let body = content;
  if (h1 !== -1) {
    const heading = tree.children[h1];
    title = plain(heading).trim();
    const { start, end } = heading.position!;
    body =
      content.slice(0, start.offset) +
      content.slice(end.offset).replace(/^\r?\n/, "");
    tree.children.splice(h1, 1);
  }
  const firstPara = tree.children.find((n) => n.type === "paragraph");
  if (firstPara)
    dropLeadLabels(firstPara, locale, {
      type: "text",
      value: locale === "zh-Hans" ? "，" : ", ",
    });
  // Wikilinks stay in until getNotes knows every title; it finishes the description and summary.
  const description = firstPara
    ? plain(firstPara).replace(/==/g, "").replace(/\s+/g, " ").trim()
    : "";
  const summary = firstPara
    ? plain(firstPara, true).replace(/\s+/g, " ").trim()
    : "";
  const slug = slugify(stem);
  const targets = new Set<string>();
  visit(tree, "text", (t) => {
    for (const m of t.value.matchAll(WIKILINK))
      targets.add(slugify(linkStem(m[1])));
  });
  const coverPath = locale === "zh-Hans" ? `zh/${slug}.webp` : `${slug}.webp`;
  const headline =
    coverHeadlines.get(slug)?.[locale === "zh-Hans" ? "zh" : "en"];
  let cover: Note["cover"] = fs.existsSync(path.join(covers, coverPath))
    ? {
        kind: "art",
        src: `/blog/covers/${coverPath}`,
        width: 1200,
        height: 800,
        ...(headline && { alt: headline.join(" ") }),
      }
    : undefined;
  visit(tree, "image", (img) => {
    if (cover) return EXIT;
    const diagram = diagramAsset(img.url, locale, diagrams);
    if (!diagram || !fs.existsSync(diagram.file)) return;
    const size = svgSize(fs.readFileSync(diagram.file, "utf8"));
    if (!size) return;
    cover = { kind: "diagram", src: diagram.src, ...size };
    return EXIT;
  });
  let minutes = body.split(/\s+/).filter(Boolean).length / 200;
  if (locale === "zh-Hans") {
    const han = /\p{Script=Han}/gu;
    const characters = body.match(han)?.length ?? 0;
    const words = body.replace(han, " ").match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
    minutes = characters / 400 + words / 200;
  }
  const str = (k: string) =>
    typeof data[k] === "string" ? (data[k] as string) : undefined;
  const list = (k: string) => {
    const v = data[k];
    return Array.isArray(v) ? v : v ? [v] : [];
  };
  return {
    slug,
    title,
    section,
    type: str("type"),
    date: str("date") || undefined,
    tags: list("tags"),
    aliases: list("aliases"),
    status: str("status") || undefined,
    description,
    summary,
    readingMinutes: Math.max(1, Math.ceil(minutes)),
    links: [...targets],
    body,
    cover,
  };
}

function truncate(s: string, max: number, locale: BlogLocale): string {
  if (locale === "zh-Hans") {
    const chars = [...s];
    return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : s;
  }
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return (
    cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length) +
    "…"
  );
}

const cache = new Map<string, Note[]>();

type NoteSource = {
  locale?: BlogLocale;
  /** Root of the mirrored content and diagrams, before the locale subfolders. */
  dir?: string;
  diagrams?: string;
  covers?: string;
};

type LinkTarget = { title: string; section: Section; locale: BlogLocale };
type LinkTargets = Map<string, LinkTarget>;

function linkTargets(
  notes: Note[],
  locale: BlogLocale,
  source: NoteSource,
): LinkTargets {
  const targets: LinkTargets = new Map();
  if (locale === "zh-Hans")
    for (const note of getNotes({ ...source, locale: "en" }))
      targets.set(note.slug, {
        title: note.title,
        section: note.section,
        locale: "en",
      });
  for (const note of notes)
    targets.set(note.slug, {
      title: note.title,
      section: note.section,
      locale,
    });
  return targets;
}

/** All notes in one edition, newest first (undated notes after dated ones, then by title). */
export function getNotes({
  locale = "en",
  dir = DEVLOG_DIR,
  diagrams = DIAGRAMS_DIR,
  covers = COVERS_DIR,
}: NoteSource = {}): Note[] {
  const key = JSON.stringify([locale, dir, diagrams, covers]);
  const hit = cache.get(key);
  if (hit) return hit;
  const notes: Note[] = [];
  const subdir = locale === "zh-Hans" ? "zh" : "";
  for (const [folder, section] of SECTIONS) {
    const abs = path.join(dir, subdir, folder);
    if (!fs.existsSync(abs)) continue;
    for (const name of fs.readdirSync(abs).sort()) {
      if (!name.endsWith(".md")) continue;
      notes.push(
        readNote(
          path.join(abs, name),
          `${subdir ? subdir + "/" : ""}${folder}/${name}`,
          section,
          diagrams,
          covers,
          locale,
        ),
      );
    }
  }
  const seen = new Set<string>();
  for (const n of notes) {
    if (seen.has(n.slug)) throw new Error(`Duplicate DevLog slug "${n.slug}"`);
    seen.add(n.slug);
  }
  if (notes.length > 0) {
    const targets = linkTargets(notes, locale, { dir, diagrams, covers });
    const resolve = (s: string) =>
      s.replace(WIKILINK, (_, t: string, a?: string) =>
        wikilinkLabel(t, a, targets.get(slugify(linkStem(t))), locale),
      );
    for (const n of notes) {
      // Keep only links that resolve, so the counts reflect the rendered links.
      n.links = n.links.filter((s) => targets.has(s) && s !== n.slug);
      n.description = truncate(resolve(n.description), 160, locale);
      n.summary = summarize(resolve(n.summary), locale);
    }
  }
  notes.sort(
    (a, b) =>
      (b.date ?? "").localeCompare(a.date ?? "") ||
      a.title.localeCompare(b.title, locale),
  );
  cache.set(key, notes);
  return notes;
}

export function getNote(slug: string, source?: NoteSource): Note | undefined {
  return getNotes(source).find((n) => n.slug === slug);
}

export function getBacklinks(slug: string, source?: NoteSource): Note[] {
  return getNotes(source).filter((n) => n.links.includes(slug));
}

/** Every tag with its note count, alphabetical. */
export function getTags(source?: NoteSource): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const n of getNotes(source))
    for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

// ---- search ------------------------------------------------------------

/** Each note's published body as plain prose, by slug: no code blocks, no Markdown syntax. */
export function getSearchBodies(
  source: NoteSource = {},
): Record<string, string> {
  const locale = source.locale ?? "en";
  const notes = getNotes(source);
  const targets = linkTargets(notes, locale, source);
  const text = (node: MdRoot | RootContent): string => {
    if (node.type === "code" || node.type === "html") return "";
    if (node.type === "text" || node.type === "inlineCode") return node.value;
    if (!("children" in node)) return " ";
    const inline = ["paragraph", "heading", "tableCell"].includes(node.type);
    const joined = node.children.map(text).join("");
    return inline ? ` ${joined} ` : joined;
  };
  return Object.fromEntries(
    notes.map((n) => [
      n.slug,
      text(parser.parse(n.body))
        .replace(WIKILINK, (_, t: string, a?: string) =>
          wikilinkLabel(t, a, targets.get(slugify(linkStem(t))), locale),
        )
        .replace(/==/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    ]),
  );
}

// ---- rendering ---------------------------------------------------------

type Mark = {
  type: "mark";
  children: PhrasingContent[];
  data: { hName: "mark" };
};

/** Chinese vault links often use the stem as a placeholder alias. */
function wikilinkLabel(
  target: string,
  alias: string | undefined,
  note: LinkTarget | undefined,
  locale: BlogLocale,
): string {
  const stem = linkStem(target);
  if (alias && (locale === "en" || slugify(alias) !== slugify(stem)))
    return alias.trim();
  return note?.title ?? stem;
}

function splitWikilinks(
  value: string,
  targets: LinkTargets,
  locale: BlogLocale,
): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  let last = 0;
  for (const m of value.matchAll(WIKILINK)) {
    if (m.index > last)
      out.push({ type: "text", value: value.slice(last, m.index) });
    const slug = slugify(linkStem(m[1]));
    const target = targets.get(slug);
    const label = wikilinkLabel(m[1], m[2], target, locale);
    out.push(
      target
        ? {
            type: "link",
            url: blogPath(target.locale, `/${slug}`),
            children: [{ type: "text", value: label }],
          }
        : { type: "text", value: label },
    );
    last = m.index + m[0].length;
  }
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

type Token = PhrasingContent | { marker: true; open: boolean; close: boolean };

/** Pairs `==` markers among one parent's children, so a highlight may span inline code or bold. */
function applyHighlights(children: PhrasingContent[]): PhrasingContent[] {
  const tokens: Token[] = [];
  children.forEach((child, i) => {
    if (child.type !== "text" || !child.value.includes("=="))
      return void tokens.push(child);
    const parts = child.value.split("==");
    parts.forEach((part, j) => {
      if (j > 0) {
        const before = parts[j - 1];
        const after = part;
        const open = after
          ? !/^\s/.test(after)
          : i + 1 < children.length && children[i + 1].type !== "text";
        const close = before
          ? !/\s$/.test(before)
          : i > 0 && children[i - 1].type !== "text";
        tokens.push({ marker: true, open, close });
      }
      if (part) tokens.push({ type: "text", value: part });
    });
  });
  const out: PhrasingContent[] = [];
  let openAt = -1;
  for (const t of tokens) {
    if ("marker" in t) {
      if (openAt !== -1 && t.close && out.length > openAt) {
        const mark: Mark = {
          type: "mark",
          children: out.splice(openAt),
          data: { hName: "mark" },
        };
        out.push(mark as unknown as PhrasingContent);
        openAt = -1;
      } else if (openAt === -1 && t.open) {
        openAt = out.length;
      } else {
        out.push({ type: "text", value: "==" });
      }
    } else out.push(t);
  }
  if (openAt !== -1) out.splice(openAt, 0, { type: "text", value: "==" });
  return out;
}

function remarkDevlog(
  targets: LinkTargets,
  locale: BlogLocale,
  diagrams: string,
) {
  return (tree: MdRoot) => {
    if (tree.children[0]?.type === "paragraph")
      dropLeadLabels(tree.children[0], locale, { type: "break" });
    visit(tree, (node, index, parent) => {
      // Raw HTML (e.g. a `<file>` placeholder in prose) renders as literal text.
      if (node.type === "html" && parent && index !== undefined) {
        const text = { type: "text", value: node.value } as const;
        parent.children[index] = (
          parent.type === "root"
            ? { type: "paragraph", children: [text] }
            : text
        ) as RootContent;
        return SKIP;
      }
      // Swap the code node for an empty paragraph shell renamed to a div: a
      // `code` node always comes out of remark-rehype wrapped in <pre>.
      if (
        node.type === "code" &&
        node.lang === "mermaid" &&
        parent &&
        index !== undefined
      ) {
        parent.children[index] = {
          type: "paragraph",
          children: [],
          data: {
            hName: "div",
            hProperties: { className: ["mermaid"] },
            hChildren: [{ type: "text", value: node.value }],
          },
        };
        return SKIP;
      }
      if (node.type === "image") {
        const diagram = diagramAsset(node.url, locale, diagrams);
        if (diagram) {
          node.url = diagram.src;
          // The size reserves the figure's place, so nothing moves when it loads.
          if (fs.existsSync(diagram.file))
            node.data = {
              hProperties: svgSize(fs.readFileSync(diagram.file, "utf8")),
            };
        }
        if (diagram === null && parent && index !== undefined) {
          parent.children[index] = { type: "text", value: node.alt ?? "" };
          return SKIP;
        }
      }
    });
    // Code and inlineCode carry `value`, not children, so text rewriting never reaches them.
    visit(tree, (node) => {
      if (!("children" in node)) return;
      const p = node as Parent;
      if (!p.children.some((c) => c.type === "text")) return;
      // A parent with text children holds phrasing content only.
      const kids = (p.children as PhrasingContent[]).flatMap((c) =>
        c.type === "text" ? splitWikilinks(c.value, targets, locale) : [c],
      );
      p.children = applyHighlights(kids) as Parent["children"];
    });
  };
}

function el(
  tagName: string,
  properties: Element["properties"],
  ...children: ElementContent[]
): Element {
  return { type: "element", tagName, properties, children };
}

/** Points at a `<symbol>` of the sprite the page renders next to the body. */
const icon = (name: NoteIcon) =>
  el(
    "svg",
    { className: ["note-icon"], ariaHidden: "true" },
    el("use", { href: `#${iconId(name)}` }),
  );

const CODE_LABELS: Record<string, string> = {
  bash: "Shell",
  sh: "Shell",
  ini: "INI",
  js: "JavaScript",
  json: "JSON",
  python: "Python",
  ts: "TypeScript",
  tsx: "TSX",
  yaml: "YAML",
};

/** What a block without a language holds, told from its text. */
function plainCode(source: string): { en: string; zh: string; icon: NoteIcon } {
  if (/^\s*\$ /m.test(source))
    return { en: "Command", zh: "命令", icon: "terminal" };
  if (
    /^\s*(SELECT|CREATE|WITH|EXPLAIN|INSERT|UPDATE|DELETE|ALTER)\s/.test(source)
  )
    return { en: "SQL", zh: "SQL", icon: "sql" };
  if (
    /\w*error\b|\btraceback\b|\bfail(ed)?\b|^\s*\[?\d{4}-\d\d-\d\d[T ]/im.test(
      source,
    )
  )
    return { en: "Output", zh: "输出", icon: "log" };
  return { en: "Text", zh: "文本", icon: "text" };
}

const COPY_LABEL = { en: "Copy code", "zh-Hans": "复制代码" };

function codeFigure(
  pre: Element,
  locale: BlogLocale,
  targets: LinkTargets,
): Element {
  const code = pre.children[0] as Element;
  // A wikilink in a comment reads as its label; anywhere else in code it stays as typed.
  visit(code, "text", (text) => {
    text.value = text.value.replace(/#.*\[\[.*$/gm, (comment) =>
      comment.replace(WIKILINK, (raw, target: string, alias?: string) => {
        const note = targets.get(slugify(linkStem(target)));
        return note ? wikilinkLabel(target, alias, note, locale) : raw;
      }),
    );
  });
  const lang = (code.properties.className as string[] | undefined)
    ?.find((c) => c.startsWith("language-"))
    ?.slice("language-".length);
  const label = CODE_LABELS[lang ?? ""] ?? lang;
  const kind =
    !lang || lang === "text"
      ? plainCode(plain(code))
      : {
          en: label!,
          zh: label!,
          icon: (label === "Shell" ? "terminal" : "code") as NoteIcon,
        };
  const copy = el(
    "button",
    { type: "button", className: ["code-copy"], ariaLabel: COPY_LABEL[locale] },
    icon("copy"),
    icon("check"),
  );
  return el(
    "figure",
    { className: ["code-block"] },
    el(
      "figcaption",
      {},
      icon(kind.icon),
      { type: "text", value: locale === "zh-Hans" ? kind.zh : kind.en },
      copy,
    ),
    pre,
  );
}

/** Gives each row of a "Related" list the icon and the name of the linked note's section. */
function relatedRows(list: Element, targets: LinkTargets, locale: BlogLocale) {
  list.properties.className = ["note-rows"];
  // `[[A]] · [[B]]` is one row per link.
  list.children = list.children.flatMap((li): ElementContent[] => {
    if (li.type !== "element") return [li];
    const links = li.children.filter((c) => c.type === "element");
    const joined = li.children.every((c) =>
      c.type === "element"
        ? c.tagName === "a"
        : c.type === "text" && /^\s*·?\s*$/.test(c.value),
    );
    return joined ? links.map((a) => el("li", {}, a)) : [li];
  });
  for (const li of list.children) {
    if (li.type !== "element") continue;
    const link = li.children.find(
      (c) => c.type === "element" && c.tagName === "a",
    ) as Element | undefined;
    const target = targets.get(String(link?.properties.href).split("/").pop()!);
    if (!target) continue;
    if (li.children.length === 1)
      li.children.push(
        el(
          "small",
          {},
          { type: "text", value: kindLabel(target.section, locale) },
        ),
      );
    li.children.unshift(icon(SECTION_ICON[target.section]));
  }
}

const LESSON_PARTS = [
  [/^(Root cause|根因)$/, "cause", "target"],
  [/^(Rule going forward|以后的规则|后续规则)$/, "rule", "steps"],
  [/^(Source|来源)$/, "source", "folder"],
] as const;

/** Turns a lesson's labelled paragraphs into titled sections, each up to the next label or h2. */
function lessonParts(tree: HastRoot, locale: BlogLocale) {
  const out: HastRoot["children"] = [];
  let part: Element | undefined;
  for (const node of tree.children) {
    const isP = node.type === "element" && node.tagName === "p";
    const label = isP ? node.children[0] : undefined;
    const text =
      label?.type === "element" && label.tagName === "strong"
        ? plain(label)
        : "";
    const kind = LESSON_PARTS.find(([re]) => re.test(text));
    if (isP && kind) {
      part = el(
        "section",
        { className: ["note-part"], dataPart: kind[1] },
        icon(kind[2]),
        el("h2", {}, { type: "text", value: text }),
      );
      out.push(part);
      node.children.shift();
      const [gap, mark] = node.children;
      if (gap?.type === "text") {
        gap.value = gap.value.replace(COLON, "");
        const marked =
          !gap.value && mark?.type === "element" && mark.tagName === "mark";
        const first = marked ? mark.children[0] : gap;
        if (first.type === "text")
          first.value = capitalize(first.value, locale);
      }
      if (plain(node).trim()) part.children.push(node);
      continue;
    }
    if (node.type === "element" && node.tagName === "h2") part = undefined;
    if (part) part.children.push(node as ElementContent);
    else out.push(node);
  }
  tree.children = out;
}

const EXAMPLE = /^(Example usage|Usage example|用例)[:：]$/;

/** Moves a line that only announces the quote after it into that quote, as its title. */
function quoteTitles(tree: HastRoot) {
  const kids = tree.children.filter((n) => n.type === "element");
  for (const [i, node] of kids.entries()) {
    const quote = kids[i + 1];
    const text = plain(node).trim();
    if (node.tagName !== "p" || quote?.tagName !== "blockquote") continue;
    if (!EXAMPLE.test(text)) continue;
    quote.children.unshift(
      el(
        "p",
        { className: ["quote-title"] },
        { type: "text", value: text.slice(0, -1) },
      ),
    );
    tree.children.splice(tree.children.indexOf(node), 1);
  }
}

/** What a list means under its heading: linked notes, marked items or numbered steps. */
function sectionLists(
  tree: HastRoot,
  related: Set<string>,
  targets: LinkTargets,
  locale: BlogLocale,
) {
  let heading: NoteIcon | null = null;
  for (const node of tree.children) {
    if (node.type !== "element") continue;
    if (node.tagName === "h2") heading = headingIcon(plain(node));
    if (heading === "link") {
      visit(node, "element", (a: Element) => {
        const slug = String(a.properties.href).split("/").pop()!;
        if (a.tagName === "a" && targets.has(slug)) related.add(slug);
      });
      if (node.tagName === "ul") relatedRows(node, targets, locale);
    } else if (
      node.tagName === "ul" &&
      (heading === "excluded" || heading === "lightbulb")
    ) {
      node.properties.className = ["note-marks", `note-marks-${heading}`];
      for (const li of node.children)
        if (li.type === "element") li.children.unshift(icon(heading));
    } else if (
      node.tagName === "ol" &&
      heading &&
      ["timeline", "steps", "repeat", "flow"].includes(heading)
    )
      node.properties.className = ["note-steps"];
  }
}

/** The frame a code block or a diagram grows in when it is wider than the reading column. */
const bleed = (box: Element) => el("div", { className: ["bleed"] }, box);

/** Lets a long path or identifier in a cell wrap: after its punctuation, else every 20 characters. */
function breakable(node: Element) {
  node.children = node.children.flatMap((kid, at): ElementContent[] => {
    if (kid.type === "element") {
      breakable(kid);
      // No line breaks between "、" and a "/path", which chains a list of them into one word.
      if (kid.tagName === "code" && at > 0) return [el("wbr", {}), kid];
    }
    if (kid.type !== "text") return [kid];
    return kid.value
      .replace(/[!-~]{16,}/g, (token) =>
        token
          .replace(/[/._:=,&?(-](?=\w)/g, "$&\0")
          .replace(/[^\0]{20}(?=[^\0])/g, "$&\0"),
      )
      .split("\0")
      .flatMap((value, i): ElementContent[] => [
        ...(i ? [el("wbr", {})] : []),
        { type: "text", value },
      ]);
  });
}

/**
 * Names each body cell after its column, for the stacked rows a phone shows. The roles keep it a
 * table to a screen reader when CSS lays its cells out as blocks.
 */
function stackable(table: Element) {
  table.properties.role = "table";
  const labels: string[] = [];
  visit(table, "element", (node: Element) => {
    if (node.tagName === "thead" || node.tagName === "tbody")
      node.properties.role = "rowgroup";
    if (node.tagName === "th") {
      node.properties.role = "columnheader";
      labels.push(plain(node).trim());
      breakable(node);
      return SKIP;
    }
    if (node.tagName !== "tr") return;
    node.properties.role = "row";
    node.children
      .filter((c): c is Element => c.type === "element" && c.tagName === "td")
      .forEach((cell, i) => {
        cell.properties.role = i ? "cell" : "rowheader";
        // The first cell heads its block, so it needs no label.
        if (i && labels[i]) cell.properties.dataLabel = labels[i];
        breakable(cell);
      });
  });
}

function rehypeDevlog(
  toc: TocEntry[],
  related: Set<string>,
  targets: LinkTargets,
  locale: BlogLocale,
) {
  return (tree: HastRoot) => {
    sectionLists(tree, related, targets, locale);
    lessonParts(tree, locale);
    quoteTitles(tree);
    visit(tree, "element", (node: Element, index, parent) => {
      if (
        (node.tagName === "h2" || node.tagName === "h3") &&
        node.properties.id
      ) {
        toc.push({
          depth: node.tagName === "h2" ? 2 : 3,
          id: String(node.properties.id),
          text: plain(node).trim(),
        });
      }
      if (node.tagName === "blockquote") node.children.unshift(icon("quote"));
      if (node.tagName === "pre" && parent && index !== undefined) {
        parent.children[index] = bleed(codeFigure(node, locale, targets));
        return SKIP;
      }
      if (node.tagName === "table" && parent && index !== undefined) {
        stackable(node);
        parent.children[index] = el("div", { className: ["table-wrap"] }, node);
        return SKIP;
      }
      const classes = node.properties.className as string[] | undefined;
      if (classes?.includes("mermaid") && parent && index !== undefined) {
        parent.children[index] = bleed(node);
        return SKIP;
      }
      if (node.tagName === "img") {
        node.properties.loading = "lazy";
        // An image alone in its paragraph is a figure. Its caption is the alt text,
        // which a screen reader already gets from the image.
        if (
          parent?.type === "element" &&
          parent.tagName === "p" &&
          parent.children.length === 1
        ) {
          parent.tagName = "figure";
          // The drawing scales to the column, so it links to a page showing it at full size.
          const alt = String(node.properties.alt ?? "");
          const open = locale === "zh-Hans" ? "查看原图" : "Open full size";
          const link = el(
            "a",
            {
              className: ["figure-zoom"],
              href: String(node.properties.src).replace(
                /^\/blog\/diagrams\/(.*)\.svg$/,
                "/blog/figure/$1",
              ),
              target: "_blank",
              rel: ["noopener"],
              ariaLabel: alt
                ? `${open}${locale === "zh-Hans" ? "：" : ": "}${alt}`
                : open,
            },
            node,
          );
          parent.children = [el("div", { className: ["figure-box"] }, link)];
          if (node.properties.alt)
            parent.children.push(
              el(
                "figcaption",
                { ariaHidden: "true" },
                { type: "text", value: String(node.properties.alt) },
              ),
            );
          return SKIP;
        }
      }
    });
  };
}

/**
 * Wraps each `▒` run the sync left in place of redacted text, code included
 * (runs after Shiki). Mermaid source stays plain: the client parses it as text.
 */
function rehypeMosaic(locale: BlogLocale) {
  return (tree: HastRoot) => {
    visit(tree, "text", (node, index, parent) => {
      if (!parent || index === undefined || !REDACTED_RUN.test(node.value))
        return;
      if (
        parent.type === "element" &&
        (parent.properties.className as string[] | undefined)?.includes(
          "mermaid",
        )
      )
        return;
      const parts = node.value
        .split(REDACTED_RUN)
        .flatMap((value, i): ElementContent[] =>
          !value
            ? []
            : i % 2
              ? [
                  {
                    type: "element",
                    tagName: "span",
                    properties: {
                      className: ["redacted"],
                      role: "img",
                      ariaLabel: redactedLabel(locale),
                    },
                    children: [{ type: "text", value }],
                  },
                ]
              : [{ type: "text", value }],
        );
      parent.children.splice(index, 1, ...parts);
      return [SKIP, index + parts.length];
    });
  };
}

export async function renderNote(
  note: Note,
  source: NoteSource = {},
): Promise<{
  html: string;
  toc: TocEntry[];
  /** Slugs of the notes linked under the "Related" heading. */
  related: string[];
  hasMermaid: boolean;
}> {
  const locale = source.locale ?? "en";
  const targets = linkTargets(getNotes(source), locale, source);
  const toc: TocEntry[] = [];
  const related = new Set<string>();
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(() => remarkDevlog(targets, locale, source.diagrams ?? DIAGRAMS_DIR))
    .use(remarkRehype)
    .use(rehypeSlug)
    .use(() => rehypeDevlog(toc, related, targets, locale))
    .use(rehypeShiki, {
      themes: {
        light: "github-light-high-contrast",
        dark: "github-dark-default",
      },
      defaultColor: false,
      lazy: true,
      defaultLanguage: "text",
      fallbackLanguage: "text",
    })
    .use(() => rehypeMosaic(locale))
    .use(rehypeStringify)
    .process(note.body);
  const html = String(file);
  return {
    html,
    toc,
    related: [...related],
    hasMermaid: html.includes('<div class="mermaid">'),
  };
}
