import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { Note } from "@/lib/devlog";
import TagPage from "./tag-page";

const { notes } = vi.hoisted(() => ({ notes: [] as unknown[] }));
vi.mock("@/lib/devlog", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/devlog")>()),
  getNotes: () => notes,
  getTags: () => [],
}));

const fill = (count: number) =>
  notes.splice(
    0,
    notes.length,
    ...Array.from(
      { length: count },
      (_, i): Partial<Note> => ({
        slug: `n${i}`,
        title: `Note ${i}`,
        section: "Debug cases",
        date: "2026-12-01",
        tags: ["ci"],
      }),
    ),
  );

const foldsAt = async (count: number) => {
  fill(count);
  const { container, unmount } = render(
    await TagPage({ params: Promise.resolve({ tag: "ci" }), locale: "en" }),
  );
  const found = container.querySelectorAll("details").length;
  unmount();
  return found;
};

describe("TagPage", () => {
  it("folds like the index only above 24 rows", async () => {
    expect(await foldsAt(24)).toBe(0);
    // The month, and its own toggle for the rows past 12.
    expect(await foldsAt(25)).toBe(2);
  });
});
