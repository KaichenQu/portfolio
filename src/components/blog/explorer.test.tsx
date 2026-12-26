import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import Explorer, { type ExplorerGroup } from "./explorer";

const usePathname = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => usePathname() }));

const note = (slug: string, title: string, tags: string[]) => ({
  slug,
  title,
  tags,
  aliases: [] as string[],
  summary: "",
});

const groups: ExplorerGroup[] = [
  {
    section: "Debug cases",
    notes: [
      note("cache-goes-stale", "Cache goes stale", ["debug", "cache"]),
      note("port-conflict", "Port conflict on boot", ["debug", "network"]),
    ],
  },
  {
    section: "Glossary",
    notes: [note("etag", "ETag", ["glossary", "cache"])],
  },
];

const sectionButton = (name: string) =>
  screen.getByRole("button", { name: new RegExp(name) });

beforeEach(() => {
  usePathname.mockReturnValue("/blog/port-conflict");
});

describe("Explorer", () => {
  it("shows a count per section and opens only the current note's section", () => {
    render(<Explorer groups={groups} />);

    expect(sectionButton("Debug cases")).toHaveTextContent("2");
    expect(sectionButton("Debug cases")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(sectionButton("Glossary")).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("link", { name: "Port conflict on boot" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.queryByRole("link", { name: "ETag" }),
    ).not.toBeInTheDocument();
  });

  it("collapses and expands a section", () => {
    render(<Explorer groups={groups} />);

    fireEvent.click(sectionButton("Glossary"));
    expect(screen.getByRole("link", { name: "ETag" })).toBeInTheDocument();
    fireEvent.click(sectionButton("Debug cases"));
    expect(
      screen.queryByRole("link", { name: "Cache goes stale" }),
    ).not.toBeInTheDocument();
  });

  it("closes the panel when focus moves past it, not within it", () => {
    render(
      <>
        <Explorer groups={groups} />
        <a href="/after">After</a>
      </>,
    );
    const toggle = sectionButton("Browse notes");
    fireEvent.click(toggle);

    act(() => sectionButton("Glossary").focus());
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    act(() => screen.getByRole("link", { name: "After" }).focus());
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "After" })).toHaveFocus();
  });

  it("lists ranked matches flat, with their section, then the sections again", async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ etag: "a stale entity tag" }),
    });
    vi.stubGlobal("fetch", fetch);
    render(<Explorer groups={groups} />);
    const input = screen.getByRole("searchbox", { name: "Search notes" });
    const links = () =>
      within(screen.getByRole("navigation"))
        .queryAllByRole("link")
        .map((a) => a.getAttribute("href"));
    expect(fetch).not.toHaveBeenCalled();

    // Title first, then the note whose body holds the word once it arrives.
    fireEvent.change(input, { target: { value: "STALE" } });
    expect(links()).toEqual(["/blog/cache-goes-stale"]);
    await waitFor(() =>
      expect(links()).toEqual(["/blog/cache-goes-stale", "/blog/etag"]),
    );
    expect(screen.getByRole("link", { name: /ETag/ })).toHaveTextContent(
      "Glossarya stale entity tag",
    );
    fireEvent.change(input, { target: { value: "nothing-matches" } });
    expect(screen.getByText("No matching notes.")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/blog/search-index.json");

    fireEvent.change(input, { target: { value: "" } });
    expect(sectionButton("Debug cases")).toHaveTextContent("2");
    vi.unstubAllGlobals();
  });
});
