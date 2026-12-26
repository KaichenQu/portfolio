import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Note } from "@/lib/devlog";
import { NoteRows, Timeline, noteDate } from "./note-list";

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

  it("writes the kind, the month and the date in Chinese on the Chinese edition", () => {
    render(<Timeline notes={notes.slice(0, 1)} locale="zh-Hans" />);
    expect(screen.getByRole("link")).toHaveTextContent("排错");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("12月");
    expect(noteDate("2026-12-01", "zh-Hans")).toBe("2026年12月1日");
  });
});
