import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import NextLink from "next/link";
import type { IndexedNote } from "@/lib/blog-search-index";
import NoteSearch from "./explorer";

const note = (slug: string, title: string, body = ""): IndexedNote => ({
  slug,
  title,
  tags: [],
  aliases: [],
  summary: "",
  section: "Glossary",
  body,
});

const NOTES = [
  note("cache-goes-stale", "Cache goes stale"),
  note("etag", "ETag", "a stale entity tag"),
];

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(NOTES),
  });
  vi.stubGlobal("fetch", fetchMock);
  history.replaceState(null, "", "/blog");
});
afterEach(() => vi.unstubAllGlobals());

const field = () => screen.getByRole("searchbox", { name: "Search notes" });
const type = (value: string) =>
  fireEvent.change(field(), { target: { value } });
const results = () =>
  [...document.querySelectorAll(".index-results a")].map((a) =>
    a.getAttribute("href"),
  );
const press = (key: string) =>
  fireEvent.keyDown(document.activeElement!, { key });

describe("NoteSearch", () => {
  it("fetches the notes on first focus, not before", () => {
    render(<NoteSearch>timeline</NoteSearch>);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.focus(field());
    fireEvent.focus(field());
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/blog/search-index.json",
    );
  });

  it("shows ranked matches with their section and snippet in place of the timeline", async () => {
    render(<NoteSearch>timeline</NoteSearch>);
    type("STALE");
    await waitFor(() =>
      expect(results()).toEqual(["/blog/cache-goes-stale", "/blog/etag"]),
    );
    expect(screen.getByRole("link", { name: /ETag/ })).toHaveTextContent(
      "GlossaryETaga stale entity tag",
    );
    expect(screen.getByText("timeline")).not.toBeVisible();

    type("nothing-matches");
    expect(screen.getByRole("status")).toHaveTextContent("No matching notes.");
    type("");
    expect(screen.getByText("timeline")).toBeVisible();
  });

  it("keeps the timeline, and says nothing, while the notes are loading", async () => {
    let arrive!: (response: unknown) => void;
    fetchMock.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    render(<NoteSearch>timeline</NoteSearch>);
    type("stale");
    expect(screen.getByText("timeline")).toBeVisible();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    arrive({ ok: true, json: () => Promise.resolve(NOTES) });
    await waitFor(() => expect(results()).toHaveLength(2));
    expect(screen.getByText("timeline")).not.toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("2 results");
  });

  it("leaves the arrows and Escape to an input method that is composing", async () => {
    render(<NoteSearch />);
    field().focus();
    type("stale");
    await waitFor(() => expect(results()).toHaveLength(2));
    fireEvent.keyDown(field(), { key: "ArrowDown", isComposing: true });
    fireEvent.keyDown(field(), { key: "Escape", keyCode: 229 });
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("stale");
  });

  it("keeps the query in the URL, and a rail link clears it", async () => {
    history.replaceState(null, "", "/blog?topic=frontend");
    render(
      <NoteSearch rail={<a href="#m-2026-12">Dec</a>}>timeline</NoteSearch>,
    );
    type("sta");
    type("stale");
    // Not on the keystroke, only once typing pauses.
    expect(location.search).toBe("?topic=frontend");
    await waitFor(() =>
      expect(location.search).toBe("?topic=frontend&q=stale"),
    );
    await waitFor(() => expect(results()).toHaveLength(2));
    fireEvent.click(screen.getByRole("link", { name: "Dec" }));
    expect(field()).toHaveValue("");
    expect(location.search).toBe("?topic=frontend");
    expect(screen.getByText("timeline")).toBeVisible();
  });

  it("writes an emptied field to the URL at once", async () => {
    history.replaceState(null, "", "/blog?q=stale");
    render(<NoteSearch />);
    type("");
    expect(location.search).toBe("");
  });

  it("writes the URL before another link is followed, and the Blog link clears", async () => {
    render(
      <>
        <NextLink href="/blog">Blog</NextLink>
        <a href="#elsewhere">Elsewhere</a>
        <NoteSearch />
      </>,
    );
    type("stale");
    fireEvent.click(screen.getByRole("link", { name: "Elsewhere" }));
    expect(location.search).toBe("?q=stale");
    fireEvent.click(screen.getByRole("link", { name: "Blog" }));
    expect(field()).toHaveValue("");
    expect(location.search).toBe("");
  });

  it("walks the results with the arrows and clears with Escape", async () => {
    render(<NoteSearch />);
    field().focus();
    type("stale");
    await waitFor(() => expect(results()).toHaveLength(2));
    const [first, second] = [
      ...document.querySelectorAll<HTMLAnchorElement>(".index-results a"),
    ];

    press("ArrowDown");
    expect(first).toHaveFocus();
    press("ArrowDown");
    expect(second).toHaveFocus();
    press("ArrowDown");
    expect(second).toHaveFocus();
    press("ArrowUp");
    press("ArrowUp");
    expect(field()).toHaveFocus();
    press("ArrowDown");
    press("Escape");
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("");
    expect(results()).toEqual([]);
  });

  it("takes its query from ?q= and focuses the field", async () => {
    history.replaceState(null, "", "/blog?q=etag");
    render(<NoteSearch />);
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("etag");
    await waitFor(() => expect(results()).toEqual(["/blog/etag"]));
  });
});
