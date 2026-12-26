import fs from "fs";
import path from "path";
import { DIAGRAMS_DIR } from "@/lib/devlog";
import { zoomPage } from "@/lib/zoom-page";

/** The full-size page a figure links to: one per diagram file, built ahead, listed nowhere. */
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return fs
    .readdirSync(DIAGRAMS_DIR, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".svg"))
    .map((name) => ({ file: name.slice(0, -4).split(path.sep) }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string[] }> },
) {
  const { file } = await params;
  const name = `${file.join("/")}.svg`;
  const svg = fs.readFileSync(path.join(DIAGRAMS_DIR, name), "utf8");
  // The SVG's own title is already markup; a file name is not.
  const title =
    /<title[^>]*>([^<]*)<\/title>/.exec(svg)?.[1] ??
    name.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  const alt = title.replaceAll('"', "&quot;");
  // Encoded by segment: a `#` or a quote in a name would cut the address short.
  const src = `/blog/diagrams/${file.map(encodeURIComponent).join("/")}.svg`;
  return new Response(
    zoomPage(
      file[0] === "zh" ? "zh-Hans" : "en",
      title,
      `<img src="${src}" alt="${alt}">`,
    ),
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}
