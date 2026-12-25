import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { pickArt } from "@/lib/blog-art";
import { getNote, getNotes } from "@/lib/devlog";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "DevLog note";
export const dynamicParams = false;

export function generateStaticParams() {
  return getNotes().map((n) => ({ slug: n.slug }));
}

const read = (path: string) => readFileSync(join(process.cwd(), "src", path));
const ART_DIR = "components/blog/art";

/** The note's drawing as a data URL: its CSS variables become the light theme's values. */
function drawing(note: Parameters<typeof pickArt>[0]) {
  const { name, hue } = pickArt(note);
  const css = read(`${ART_DIR}/art.css`).toString();
  const ink = (key: string) =>
    css.match(new RegExp(`--blog-art-${key}: (#\\w+)`))![1];
  const svg = read(`${ART_DIR}/${name}.svg`)
    .toString()
    .replaceAll("var(--art-patch,var(--art-hue))", ink(hue))
    .replace(/var\(--blog-art-(\w+)\)/g, (_, key) => ink(key));
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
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
        justifyContent: "space-between",
        alignItems: "center",
        padding: "64px 72px",
        background: "#faf9f5",
        color: "#141413",
        fontFamily: "sans",
        fontSize: 28,
      }}
    >
      <div
        style={{
          width: 640,
          height: "100%",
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
            fontSize: length > 110 ? 42 : length > 70 ? 50 : 62,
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
      {/* eslint-disable-next-line jsx-a11y/alt-text -- drawn into a PNG */}
      <img src={drawing(note)} width={372} height={372} />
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
