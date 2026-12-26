import { expect, it } from "vitest";
import { readableClasses } from "./mermaid";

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
