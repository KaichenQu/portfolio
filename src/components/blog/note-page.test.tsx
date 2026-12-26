import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { BlogLocale } from "@/lib/blog-locale";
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
  aliases: [],
  readingMinutes: 4,
  ...extra,
});

// Newest first, as getNotes returns them.
const notes = [
  note("newest", "Design cases"),
  note("term", "Glossary"),
  note("middle", "Debug cases", { date: "2026-12-20", status: "solved" }),
  note("oldest", "Design cases"),
  note("2026-07-13-stl-viewer-retry-button-does-nothing", "Debug cases"),
];

vi.mock("@/lib/devlog", () => ({
  getNotes: () => notes,
  getNote: (slug: string) => notes.find((n) => n.slug === slug),
  getBacklinks: () => [notes[0], notes[3]],
  renderNote: ({ slug }: Note) => ({
    html: '<h2 id="fix">Fix</h2><figure class="code-block"><pre>x\n</pre><button class="code-copy" aria-label="Copy code"></button></figure>',
    dek: "One <code>UPDATE</code> waits.",
    toc: [
      { depth: 2, id: "fix", text: "Fix" },
      ...(slug === "middle"
        ? [{ depth: 2, id: "end", text: "Something else" }]
        : []),
    ],
    related: slug === "middle" ? ["newest"] : ["newest", "oldest"],
    hasMermaid: false,
  }),
}));

const show = async (slug: string, locale: BlogLocale = "en") =>
  render(await NotePage({ params: Promise.resolve({ slug }), locale }));

describe("note page", () => {
  it("heads a case that has a cover with it, and any other note with its icon", async () => {
    const drawn = await show("2026-07-13-stl-viewer-retry-button-does-nothing");
    const banner = drawn.container.querySelector(".note-title > .note-banner")!;
    expect(banner).toHaveAttribute("data-kind", "debug");
    expect(banner).toHaveAttribute("aria-hidden", "true");
    expect(banner.querySelector("use")).toHaveAttribute(
      "href",
      expect.stringMatching(/#cover$/),
    );
    // Without it the banner shrinks the cover instead of cutting it.
    expect(banner.querySelector("use")).toHaveAttribute("height", "800");
    drawn.unmount();

    const { container } = await show("term");
    expect(container.querySelector(".note-banner")).toBeNull();
    expect(
      container.querySelector(".note-title > .note-topic"),
    ).toHaveAttribute("aria-hidden", "true");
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

  it("lists contents only when there are two or more sections", async () => {
    const { unmount } = await show("middle");
    const toc = screen.getByRole("navigation", { name: "Contents" });
    const [fix, end] = within(toc).getAllByRole("link");
    expect(fix.querySelector("svg")).not.toBeNull();
    expect(end.querySelector("svg")).toBeNull();
    unmount();
    await show("term");
    expect(screen.queryByRole("navigation", { name: "Contents" })).toBeNull();
  });

  it("leaves notes listed under Related out of the backlinks", async () => {
    const { unmount } = await show("middle");
    const back = screen.getByRole("navigation", { name: "Backlinks" });
    expect(
      within(back)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/blog/oldest"]);
    unmount();
    await show("term");
    expect(screen.queryByRole("navigation", { name: "Backlinks" })).toBeNull();
  });

  it("copies a code block and says so", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await show("term");
    const button = screen.getByRole("button", { name: "Copy code" });
    fireEvent.click(button);
    expect(await screen.findByText("Copied")).toHaveAttribute("role", "status");
    expect(writeText).toHaveBeenCalledWith("x");
    expect(button).toHaveAttribute("data-copied");
    vi.unstubAllGlobals();
  });

  it.each([
    ["en", "Copy failed", { writeText: () => Promise.reject(new Error("no")) }],
    ["zh-Hans", "复制失败", undefined],
  ] as const)(
    "says in %s that a copy failed, and selects the code",
    async (locale, message, clipboard) => {
      vi.stubGlobal("navigator", { clipboard });
      await show("term", locale);
      const button = screen.getByRole("button", { name: "Copy code" });
      fireEvent.click(button);
      expect(await screen.findByText(message)).toHaveAttribute(
        "role",
        "status",
      );
      expect(button).not.toHaveAttribute("data-copied");
      expect(String(getSelection())).toBe("x\n");
      vi.unstubAllGlobals();
    },
  );
});
