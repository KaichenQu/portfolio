// @vitest-environment node
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, expect, it, vi } from "vitest";
import { GET, generateStaticParams } from "./route";

const dir = vi.hoisted(() => ({ DIAGRAMS_DIR: "" }));
vi.mock("@/lib/devlog", () => dir);

dir.DIAGRAMS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "figures-"));
fs.mkdirSync(path.join(dir.DIAGRAMS_DIR, "zh"));
for (const name of ["a.svg", "zh/a.svg", 'b"#c.svg'])
  fs.writeFileSync(path.join(dir.DIAGRAMS_DIR, name), "<svg></svg>");
afterAll(() => fs.rmSync(dir.DIAGRAMS_DIR, { recursive: true }));

const page = async (...file: string[]) =>
  (
    await GET(new Request("http://x"), { params: Promise.resolve({ file }) })
  ).text();

it("builds a phone-sized page for every diagram, in its edition's language", async () => {
  expect(generateStaticParams()).toContainEqual({ file: ["zh", "a"] });

  const zh = await page("zh", "a");
  expect(zh).toContain('<html lang="zh-Hans">');
  expect(zh).toContain('content="width=device-width, initial-scale=1"');
  expect(zh).toContain('<img src="/blog/diagrams/zh/a.svg"');
  expect(await page("a")).toContain('<html lang="en">');
});

it("keeps a name with a quote or a hash whole", async () => {
  expect(await page('b"#c')).toContain(
    '<img src="/blog/diagrams/b%22%23c.svg" alt="b&quot;#c.svg">',
  );
});
