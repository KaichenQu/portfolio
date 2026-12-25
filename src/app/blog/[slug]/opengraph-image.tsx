import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LucideIcon } from "lucide-react";
import { ImageResponse } from "next/og";
import { createElement, type ReactElement } from "react";
import { COVERS } from "@/components/blog/covers";
import { ART_KIND, noteIcon } from "@/lib/blog-art";
import { getNote, getNotes, type Note } from "@/lib/devlog";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "DevLog note";
export const dynamicParams = false;

export function generateStaticParams() {
  return getNotes().map((n) => ({ slug: n.slug }));
}

const read = (path: string) => readFileSync(join(process.cwd(), "src", path));

/** The light theme's `--cv-*` values for a kind: a share card has no custom properties. */
function colours(kind: string): Record<string, string> {
  const css = read("components/blog/blog-theme.css").toString();
  const rule = (selector: string) =>
    css.split(`\n${selector} {`)[1].split("}")[0];
  return Object.fromEntries(
    [
      ...(
        rule(".blog-root [data-kind]") +
        rule(`.blog-root [data-kind="${kind}"]`)
      ).matchAll(/--cv-(\w): (#\w+)/g),
    ].map(([, key, value]) => [key, value]),
  );
}

/** Satori cannot call the forwardRef components lucide exports, so render one down to its svg. */
function iconSvg(icon: LucideIcon, props: object) {
  type Ref = { render: (props: unknown, ref: null) => ReactElement };
  let element: ReactElement = createElement(icon, props);
  while (typeof element.type !== "string")
    element = (element.type as unknown as Ref).render(element.props, null);
  return element;
}

const HALF = { width: size.width / 2, height: size.height };

/** The right half: the note's cover cropped around its centre, else its icon on its tint. */
function picture(note: Note) {
  const colour = colours(ART_KIND[note.section]);
  if (!(note.slug in COVERS))
    return (
      <div
        style={{
          ...HALF,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: colour.g,
        }}
      >
        {iconSvg(noteIcon(note), {
          size: 300,
          color: colour.k,
          strokeWidth: 1.25,
        })}
      </div>
    );
  const width = (800 * HALF.width) / HALF.height;
  const svg = read(`components/blog/covers/${note.slug}.svg`)
    .toString()
    .replace('"0 0 1200 800"', `"${600 - width / 2} 0 ${width} 800"`)
    .replace(/var\(--cv-(\w)\)/g, (_, key) => colour[key]);
  return (
    // eslint-disable-next-line jsx-a11y/alt-text -- drawn into a PNG
    <img
      src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`}
      {...HALF}
    />
  );
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const note = getNote((await params).slug)!;
  const { length } = note.title;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#faf9f5",
        color: "#141413",
        fontFamily: "sans",
        fontSize: 28,
      }}
    >
      <div
        style={{
          ...HALF,
          padding: "56px 48px 56px 64px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", fontFamily: "serif", fontSize: 36 }}>
          DevLog
        </div>
        <div
          style={{
            display: "flex",
            fontFamily: "serif",
            fontSize: length > 110 ? 36 : length > 70 ? 42 : 52,
            lineHeight: 1.16,
            letterSpacing: "-0.014em",
          }}
        >
          {note.title.replace(/ (\S+)$/, "\u00a0$1")}
        </div>
        <div style={{ display: "flex", color: "#5e5d59" }}>
          kelsonqu.com/blog
        </div>
      </div>
      {picture(note)}
    </div>,
    {
      ...size,
      fonts: [
        { name: "serif", data: read("app/blog/[slug]/og-serif.ttf") },
        { name: "sans", data: read("app/blog/[slug]/og-sans.ttf") },
      ],
    },
  );
}
