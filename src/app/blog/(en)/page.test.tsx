import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { Note } from "@/lib/devlog";
import BlogIndex from "./page";
import ChineseBlogIndex from "../zh/page";

const note = (slug: string, section: Note["section"], date?: string): Note => ({
  slug,
  title: `Title ${slug}`,
  section,
  date,
  tags: [],
  description: "",
  summary: `Summary ${slug}`,
  aliases: [],
  readingMinutes: 1,
  links: [],
  body: "",
});

const NOTES = [
  {
    ...note("design-new", "Design cases", "2026-11-04"),
    type: "case-design",
    status: "wip",
  },
  {
    ...note("debug-mid", "Debug cases", "2026-10-01"),
    type: "case-debug",
    status: "solved",
  },
  note("design-mid", "Design cases", "2026-10-01"),
  { ...note("debug-old", "Debug cases", "2026-06-01"), status: "open" },
  {
    ...note("map", "Maps"),
    links: ["design-new", "debug-mid", "shortcuts", "lesson", "pattern"],
  },
  { ...note("second-map", "Maps"), links: ["design-new", "term", "term-2"] },
  // Links no case, so it gets no chip.
  { ...note("term-map", "Maps"), links: ["term", "lesson"] },
  note("pattern", "Techniques", "2026-10-03"),
  // The newest note, alone in its month.
  note("lesson", "Lessons", "2026-12-05"),
  note("shortcuts", "Cheatsheets"),
  { ...note("term", "Glossary"), title: "Title ▒▒ term", type: "glossary" },
  note("term-2", "Glossary"),
  note("term-3", "Glossary"),
];

// The translation sorts same-day cases and undated topics differently.
const ZH_NOTES = [
  "design-new",
  "design-mid",
  "debug-mid",
  "debug-old",
  "second-map",
  "map",
  "term-map",
  "pattern",
  "lesson",
  "shortcuts",
  "term",
].map((slug) => ({
  ...NOTES.find((n) => n.slug === slug)!,
  title: slug === "design-new" ? "译文 ▒▒ term" : `译文 ${slug}`,
}));

vi.mock("@/lib/devlog", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/devlog")>()),
  getNotes: ({ locale }: { locale?: string } = {}) =>
    locale === "zh-Hans" ? ZH_NOTES : NOTES,
}));
vi.mock("next/navigation", async (importActual) => ({
  ...(await importActual<typeof import("next/navigation")>()),
  useSearchParams: () => new URLSearchParams(location.search),
}));

const hrefs = (element: HTMLElement) =>
  within(element)
    .getAllByRole("link")
    .map((a) => a.getAttribute("href"));

beforeEach(() => history.replaceState(null, "", "/blog"));

/** The links the reader sees, in document order. */
const rows = () =>
  [...document.querySelectorAll<HTMLAnchorElement>("[data-row-link]")]
    .filter((a) => {
      // blog-index.css, not loaded here, hides the All view behind a topic's.
      if (
        a.closest('[data-view="all"]') &&
        document.querySelector('[data-view="topic"]')
      )
        return false;
      for (let el: HTMLElement | null = a; el; el = el.parentElement)
        if (getComputedStyle(el).display === "none") return false;
      return true;
    })
    .map((a) => a.getAttribute("href")!.replace(/^\/blog(\/zh)?\//, ""));

const topicNav = (name = "Topics") => screen.getByRole("navigation", { name });

const ALL = [
  // The lead, then the timeline. The lead is alone in its month here, so the
  // month keeps its row.
  "design-new",
  "design-new",
  "debug-mid",
  "design-mid",
  "debug-old",
];

describe("BlogIndex", () => {
  it("lists cases only, in the lead, the months, the topics and their counts", () => {
    render(<BlogIndex />);
    expect(hrefs(topicNav())).toEqual([
      "/blog",
      "/blog?topic=map",
      "/blog?topic=second-map",
    ]);
    expect(
      within(topicNav()).getByRole("link", { name: "All 4", current: "page" }),
    ).toBeInTheDocument();
    expect(
      within(topicNav()).getByRole("link", { name: "Title map 2" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".index-lead")).toHaveAttribute(
      "href",
      "/blog/design-new",
    );
    expect(rows()).toEqual(ALL);
    expect(
      [...document.querySelectorAll(".note-month > summary")].map(
        (summary) => summary.textContent,
      ),
    ).toEqual(["Nov 1", "Oct 2", "Jun 1"]);
    expect(
      within(screen.getByRole("navigation", { name: "2026" }))
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["#m-2026-11", "#m-2026-10", "#m-2026-06"]);
  });

  it("renders without a lead, a topic or a month when there is no case", () => {
    const all = NOTES.splice(0);
    NOTES.push(...all.filter((n) => !n.section.endsWith("cases")));
    onTestFinished(() => void NOTES.splice(0, NOTES.length, ...all));
    render(<BlogIndex />);
    expect(screen.getByText("No notes yet.")).toBeInTheDocument();
    expect(rows()).toEqual([]);
    expect(document.querySelector(".index-lead, details, nav")).toBeNull();
  });

  it("leads with the newest drawn note and keeps the newer ones in the timeline", () => {
    const drawn = NOTES[1] as Note;
    drawn.cover = { kind: "art", src: "/a.svg", width: 1200, height: 800 };
    onTestFinished(() => void delete drawn.cover);
    render(<BlogIndex />);
    expect(document.querySelector(".index-lead")).toHaveAttribute(
      "href",
      "/blog/debug-mid",
    );
    expect(rows()).toEqual([
      "debug-mid",
      "design-new",
      ...ALL.filter((slug) => !["debug-mid", "design-new"].includes(slug)),
    ]);
  });

  it("skips past the search field and the topics to the list", () => {
    render(<BlogIndex />);
    const target = document.querySelector<HTMLElement>("#index-notes")!;
    expect(target).toContainElement(document.querySelector(".index-lead"));
    expect(target).not.toContainElement(screen.getByRole("searchbox"));
    expect(target).toHaveAttribute("tabindex", "-1");
  });

  it("filters everything by topic, and shows all of it for an unknown one", () => {
    history.replaceState(null, "", "/blog?topic=map");
    const { rerender } = render(<BlogIndex />);
    expect(
      within(topicNav()).getByRole("link", {
        name: "Title map 2",
        current: "page",
      }),
    ).toBeInTheDocument();
    expect(rows()).toEqual(["design-new", "design-new", "debug-mid"]);
    expect(screen.getByRole("link", { name: "Title map" })).toHaveAttribute(
      "href",
      "/blog/map",
    );

    history.replaceState(null, "", "/blog?topic=second-map");
    rerender(<BlogIndex />);
    expect(rows()).toEqual(["design-new", "design-new"]);

    history.replaceState(null, "", "/blog?topic=unknown");
    rerender(<BlogIndex />);
    expect(rows()).toEqual(ALL);
  });

  it("selects a direct link's topic while parsing, hiding other rows by CSS", () => {
    history.replaceState(null, "", "/blog?topic=map");
    const { container } = render(<BlogIndex />);
    expect(container.innerHTML).toContain("document.currentScript.closest");
    expect(container.innerHTML).toContain(
      '[data-topic="1"] [data-view="all"] li:not([data-topics~="1"])',
    );
  });

  it("lists the lead's hidden row when its topic has no other that month", () => {
    NOTES.push(note("other-nov", "Design cases", "2026-11-02"));
    onTestFinished(() => void NOTES.pop());
    history.replaceState(null, "", "/blog?topic=second-map");
    render(<BlogIndex />);
    const fold = document.querySelector<HTMLElement>(
      '[data-view="topic"] details',
    )!;
    expect(fold.querySelector("summary")).toHaveTextContent("Nov 1");
    expect(hrefs(fold)).toEqual(["/blog/design-new"]);
  });

  it("counts a topic's months in the view built from the rows", () => {
    history.replaceState(null, "", "/blog?topic=map");
    render(<BlogIndex />);
    expect(
      [...document.querySelectorAll('[data-view="topic"] summary')].map(
        (summary) => summary.textContent,
      ),
    ).toEqual(["Nov 1", "Oct 1"]);
  });

  it("localizes the topic links and preserves the order and the redacted title", () => {
    history.replaceState(null, "", "/blog/zh?topic=map");
    render(<ChineseBlogIndex />);
    expect(hrefs(topicNav("主题"))).toEqual([
      "/blog/zh",
      "/blog/zh?topic=map",
      "/blog/zh?topic=second-map",
    ]);
    expect(
      within(topicNav("主题")).getByRole("link", {
        name: "译文 map 2",
        current: "page",
      }),
    ).toBeInTheDocument();
    expect(rows()).toEqual(["design-new", "design-new", "debug-mid"]);
    expect(
      screen
        .getByRole("heading", { level: 2, name: "译文 已遮盖 term" })
        .closest("a"),
    ).toHaveAttribute("href", "/blog/zh/design-new");
  });
});
