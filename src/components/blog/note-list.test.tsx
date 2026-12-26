import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Note } from "@/lib/devlog";
import { NoteList } from "./note-list";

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
    slug: "with",
    title: "With figure",
    summary: "What the figure shows.",
    date: "2026-12-01",
    status: "open",
    cover: {
      kind: "diagram",
      src: "/blog/diagrams/w.svg",
      width: 600,
      height: 400,
    },
  },
  { ...base, slug: "without", title: "Without figure" },
];

const row = (name: RegExp) => screen.getByRole("link", { name });

describe("NoteList", () => {
  it("starts with the note's icon on its kind's tint, and names the kind in the singular", () => {
    render(<NoteList notes={notes} />);
    for (const name of [/With figure/, /Without figure/]) {
      expect(row(name).querySelector(".note-art, img")).toBeNull();
      const tile = row(name).firstElementChild!;
      expect(tile).toHaveAttribute("data-kind", "debug");
      expect(tile.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(row(name)).toHaveTextContent(/Debug case(?!s)/);
    }
  });

  it("shows the summary on one line, the date in UTC and the status as an icon with its word", () => {
    render(<NoteList notes={notes} />);
    expect(screen.getByText("What the figure shows.")).toHaveClass(
      "line-clamp-1",
    );
    expect(screen.getByText("Dec 1, 2026")).toHaveAttribute(
      "datetime",
      "2026-12-01",
    );
    const status = screen.getByText("Open");
    expect(status).toHaveAttribute("data-status", "open");
    expect(status.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("writes the date and the status in Chinese on the Chinese edition", () => {
    render(<NoteList notes={notes} locale="zh-Hans" />);
    expect(screen.getByText("2026年12月1日")).toBeInTheDocument();
    expect(screen.getByText("待解决")).toBeInTheDocument();
  });
});
