import { expect, it, vi } from "vitest";
import { linkFullSize, readableClasses } from "./mermaid";

it("links a drawn diagram to a standalone copy that parses as XML", async () => {
  let blob = new Blob();
  URL.createObjectURL = vi.fn((b: Blob) => ((blob = b), "blob:x"));
  const el = document.createElement("div");
  el.innerHTML =
    '<svg viewBox="0 0 10 10"><foreignObject><div>a<br>b</div></foreignObject></svg>';

  expect(linkFullSize(el, "Open diagram full size", "#ffffff")).toBe("blob:x");

  const link = el.querySelector("a.figure-zoom")!;
  expect(link.getAttribute("href")).toBe("blob:x");
  expect(link.getAttribute("aria-label")).toBe("Open diagram full size");
  expect(link.firstElementChild?.tagName).toBe("svg");
  const text = await new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsText(blob);
  });
  const copy = new DOMParser().parseFromString(text, "image/svg+xml");
  expect(copy.querySelector("parsererror")).toBeNull();
  expect(text).toContain("background: rgb(255, 255, 255)");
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
