// @vitest-environment node
import { expect, it } from "vitest";
import { GET, generateStaticParams } from "./route";

it("builds a phone-sized page for every diagram, both editions", async () => {
  const params = generateStaticParams();
  const zh = params.find(({ file }) => file[0] === "zh")!;
  expect(params.some(({ file }) => file.length === 1)).toBe(true);

  const res = await GET(new Request("http://x"), {
    params: Promise.resolve(zh),
  });
  const html = await res.text();

  expect(res.headers.get("content-type")).toContain("text/html");
  expect(html).toContain('content="width=device-width, initial-scale=1"');
  expect(html).toContain(`<img src="/blog/diagrams/${zh.file.join("/")}.svg"`);
});
