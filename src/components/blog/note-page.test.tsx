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
  note("2026-11-05-requests-hang-then-fail-in-500-batches", "Debug cases"),
];

vi.mock("@/lib/devlog", () => ({
  getNotes: () => notes,
  getNote: (slug: string) =>
    notes.find((n) => n.slug === slug) ??
    (slug === "related" ? { ...notes[0], slug } : undefined),
  getBacklinks: () => [notes[0], notes[3]],
  renderNote: ({ slug }: Note) => ({
    html:
      '<p>One <code>UPDATE</code> waits.</p><h2 id="fix">Fix</h2><figure class="code-block"><pre>x\n</pre><button class="code-copy" aria-label="Copy code"></button></figure>' +
      (slug === "related"
        ? '<h2 id="related">Related</h2><ul></ul>'
        : ""),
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
  it("heads a case that has a cover with it, and leaves other notes without a picture", async () => {
    const drawn = await show(
      "2026-11-05-requests-hang-then-fail-in-500-batches",
    );
    const mark = drawn.container.querySelector(".note-head > .note-mark")!;
    expect(mark).toHaveAttribute("data-kind", "debug");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark.querySelector("use")).toHaveAttribute(
      "href",
      expect.stringMatching(/#cover$/),
    );
    // Without it the mark shrinks the cover instead of showing all of it.
    expect(mark.querySelector("use")).toHaveAttribute("height", "800");
    drawn.unmount();

    const { container } = await show("term");
    expect(container.querySelector(".note-mark")).toBeNull();
    expect(container.querySelector(".note-head svg")).toBeNull();
  });

  const meta = (c: HTMLElement) =>
    [...c.querySelector(".note-meta")!.querySelectorAll("span, time, a")].map(
      (e) => e.textContent,
    );

  it("shows one metadata line under the title", async () => {
    const { container } = await show("middle");
    expect(meta(container)).toEqual([
      "Debug case",
      "Solved",
      "2026-12-20",
      "4 min read",
    ]);
  });

  it("puts the tags after the text, above Related", async () => {
    const { container } = await show("related");
    const order = [...container.querySelectorAll(".note-text h2, .note-end-tags")]
      .map((e) => e.textContent)
      .slice(0, 3);
    expect(order).toEqual(["Fix", "#ci", "Related"]);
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
    const { container } = await show("term");
    expect(meta(container)).toEqual([expect.any(String), "4 min read"]);
    expect(
      screen.queryByRole("navigation", { name: "Previous and next" }),
    ).toBeNull();
  });

  it("lists contents only when there are two or more sections", async () => {
    const { unmount } = await show("middle");
    const toc = screen.getByRole("navigation", { name: "Contents" });
    expect(
      within(toc)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["#fix", "#end"]);
    expect(within(toc).getByText(/^\d+%$/)).toBeInTheDocument();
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
