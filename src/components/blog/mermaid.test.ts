import { expect, it, vi } from "vitest";
import { linkFullSize, readableClasses } from "./mermaid";

it("lays a link over a drawn diagram, to a page of it that fits a phone", async () => {
  let blob = new Blob();
  URL.createObjectURL = vi.fn((b: Blob) => ((blob = b), "blob:x"));
  // jsdom drops `src` from a rule's text, so the sheet is faked with what a browser reports.
  const sheet = {
    href: "http://site.test/_next/static/css/a.css",
    cssRules: [] as unknown[],
  };
  sheet.cssRules.push({
    cssText: '@font-face { font-family: Site; src: url("../media/f.woff2"); }',
    parentStyleSheet: sheet,
  });
  vi.spyOn(document, "styleSheets", "get").mockReturnValue([sheet] as never);
  const el = document.createElement("div");
  el.innerHTML =
    '<svg viewBox="0 0 10 10"><foreignObject><div>a<br>b</div></foreignObject></svg>';

  expect(linkFullSize(el, "zh-Hans", "#ffffff")).toBe("blob:x");

  // Beside the drawing, so the link's name does not replace the drawing's text.
  const link = el.querySelector("svg + a.figure-zoom")!;
  expect(link.getAttribute("href")).toBe("blob:x");
  expect(link.getAttribute("aria-label")).toBe("查看大图");
  expect(link.childNodes).toHaveLength(0);
  expect(blob.type).toBe("text/html");
  const page = await new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsText(blob);
  });
  expect(page).toContain('<html lang="zh-Hans">');
  expect(page).toContain('content="width=device-width, initial-scale=1"');
  expect(page).toContain("foreignObject{overflow:visible}");
  expect(page).toContain(
    'url("http://site.test/_next/static/media/f.woff2")',
  );
  expect(page).toContain("<div>a<br>b</div>");
});

it("gives a pale-filled class dark text unless it sets its own", () => {
  expect(readableClasses("  classDef bad fill:#fdd,stroke:#c00;")).toBe(
    "  classDef bad fill:#fdd,stroke:#c00,color:#111827",
  );
  const own = "classDef fix fill:#dfd,color:#030";
  expect(readableClasses(own)).toBe(own);
});

it("renames a class that shares Mermaid's own `root`, and nothing else", () => {
  expect(
    readableClasses(
      "A[root cause] --> H:::root\nclassDef root stroke:#c00\nclass H,A root",
    ),
  ).toBe(
    "A[root cause] --> H:::rootNode\nclassDef rootNode stroke:#c00\nclass H,A rootNode",
  );
  expect(readableClasses("A:::root --> B:::root")).toBe(
    "A:::rootNode --> B:::rootNode",
  );
});
