import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Note } from "@/lib/devlog";
import { NoteRows, Shelves, Timeline } from "./note-list";

const base: Omit<Note, "slug" | "title"> = {
  section: "Debug cases",
  tags: [],
  description: "",
  summary: "",
  aliases: [],
  readingMinutes: 1,
  links: [],
  body: "",
};

const notes: Note[] = [
  {
    ...base,
    slug: "new",
    title: "New one",
    date: "2026-12-03",
    tags: ["debug", "ci"],
  },
  { ...base, slug: "older", title: "Older one", date: "2025-11-21" },
];

describe("note rows", () => {
  it("shows the day, the title, the short kind and the first other tag", () => {
    render(<NoteRows notes={notes} />);
    const row = screen.getByRole("link", { name: /New one/ });
    expect(row).toHaveAttribute("href", "/blog/new");
    expect(row).toHaveTextContent("03New onedebugci");
  });

  it("groups by year and month", () => {
    render(<Timeline notes={notes} />);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "2026",
      "Dec",
      "2025",
      "Nov",
    ]);
  });

  it("writes the kind, and the month in Chinese on the Chinese edition", () => {
    render(<Timeline notes={notes.slice(0, 1)} locale="zh-Hans" />);
    expect(screen.getByRole("link")).toHaveTextContent("排错");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("12月");
  });
});

const month = (yearMonth: string, count: number): Note[] =>
  Array.from({ length: count }, (_, i) => ({
    ...base,
    slug: `${yearMonth}-${i}`,
    title: `Note ${yearMonth} ${i}`,
    date: `${yearMonth}-01`,
  }));

const folds = () =>
  [...document.querySelectorAll("details")].map((fold) => [
    fold.id,
    fold.querySelector("summary")!.textContent,
    fold.open,
    fold.querySelectorAll(":scope > ol > li").length,
  ]);

describe("folding", () => {
  it("counts the lead in its month, hiding its row unless it is alone", () => {
    const dec = month("2026-12", 3);
    const nov = month("2026-11", 1);
    const hidden = () => document.querySelectorAll("[hidden] li").length;
    const { rerender } = render(<Timeline notes={dec} lead={dec[0]} fold />);
    expect(folds()[0][1]).toBe("Dec 3");
    expect([document.querySelectorAll("li").length, hidden()]).toEqual([3, 1]);
    rerender(<Timeline notes={[...dec, ...nov]} lead={nov[0]} fold />);
    expect(folds()[1][1]).toBe("Nov 1");
    expect([document.querySelectorAll("li").length, hidden()]).toEqual([4, 0]);
  });

  it("folds any year but the newest to one line with its count", () => {
    render(
      <Timeline
        notes={[
          ...month("2026-01", 1),
          ...month("2025-12", 2),
          ...month("2025-11", 3),
        ]}
        fold
      />,
    );
    expect(folds().map(([id, label, open]) => [id, label, open])).toEqual([
      ["m-2026-01", "Jan 1", true],
      ["y-2025", "2025 5", false],
      ["m-2025-12", "Dec 2", false],
      ["m-2025-11", "Nov 3", false],
    ]);
  });

  it("opens only the newest month, at 12 rows, with the rest behind a count", () => {
    render(
      <Timeline
        notes={[...month("2026-12", 15), ...month("2026-11", 13)]}
        fold
      />,
    );
    expect(folds()).toEqual([
      ["m-2026-12", "Dec 15", true, 12],
      ["m-2026-12-more", "3 more", false, 3],
      ["m-2026-11", "Nov 13", false, 13],
    ]);
  });

  it("needs no second toggle at 12 rows", () => {
    render(<Timeline notes={month("2026-12", 12)} fold />);
    expect(folds()).toEqual([["m-2026-12", "Dec 12", true, 12]]);
  });

  it("closes each shelf under its name and count", () => {
    render(<Shelves notes={[{ ...notes[0], section: "Glossary" }]} />);
    expect(folds()).toEqual([["shelf-Glossary", "Glossary 1", false, 1]]);
  });
});
