import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { Note } from "@/lib/devlog";
import NotePage from "./note-page";

const note = (
  slug: string,
  section: Note["section"],
  extra: Partial<Note> = {},
): Note => ({
  slug,
  title: `Title ${slug}`,
  section,
  tags: ["ci"],
  description: "",
  summary: "",
  links: [],
  body: "",
  readingMinutes: 4,
  ...extra,
});

// Newest first, as getNotes returns them.
const notes = [
  note("newest", "Design cases"),
  note("term", "Glossary"),
  note("middle", "Debug cases", { date: "2026-12-20", status: "solved" }),
  note("oldest", "Design cases"),
];

vi.mock("@/lib/devlog", () => ({
  getNotes: () => notes,
  getNote: (slug: string) => notes.find((n) => n.slug === slug),
  getBacklinks: () => [],
  renderNote: () => ({
    html: '<h2 id="fix">Fix</h2>',
    dek: "One <code>UPDATE</code> waits.",
    toc: [{ depth: 2, id: "fix", text: "Fix" }],
    hasMermaid: false,
  }),
}));

const show = async (slug: string) =>
  render(await NotePage({ params: Promise.resolve({ slug }), locale: "en" }));

describe("note page", () => {
  it("tints the tile with its drawing's own hue", async () => {
    const { container } = await show("middle");
    const tile = container.querySelector<HTMLElement>(".note-tile")!;
    const hue = tile.querySelector("svg")!.style.getPropertyValue("--art-hue");
    expect(hue).toMatch(/^var\(--blog-art-\w+\)$/);
    expect(tile.style.getPropertyValue("--tile")).toBe(hue);
  });

  it("shows the lead paragraph and the facts beside the title", async () => {
    await show("middle");
    expect(screen.getByText("UPDATE").closest("p")).toHaveTextContent(
      "One UPDATE waits.",
    );
    const facts = screen
      .getAllByRole("term")
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(facts).toEqual([
      ["Kind", "Debug case"],
      ["Status", "Solved"],
      ["Date", "Dec 20, 2026"],
      ["Length", "4 min read"],
      ["Tags", "#ci"],
    ]);
  });

  it("steps between debug and design cases in time order, skipping other sections", async () => {
    await show("middle");
    const turn = screen.getByRole("navigation", { name: "Previous and next" });
    expect(
      within(turn)
        .getAllByRole("link")
        .map((a) => [a.getAttribute("rel"), a.getAttribute("href")]),
    ).toEqual([
      ["prev", "/blog/oldest"],
      ["next", "/blog/newest"],
    ]);
  });

  it("leaves out facts and neighbours a note does not have", async () => {
    await show("term");
    expect(screen.getAllByRole("term").map((t) => t.textContent)).toEqual([
      "Kind",
      "Length",
      "Tags",
    ]);
    expect(
      screen.queryByRole("navigation", { name: "Previous and next" }),
    ).toBeNull();
  });
});
