import { beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Note } from "@/lib/devlog";
import BlogLayout from "./layout";

const { getNotes, pathname, toggleTheme } = vi.hoisted(() => ({
  getNotes: vi.fn<(source?: { locale?: string }) => Partial<Note>[]>(),
  pathname: vi.fn(),
  toggleTheme: vi.fn(),
}));
vi.mock("@/lib/devlog", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/devlog")>()),
  getNotes,
}));
vi.mock("next/navigation", () => ({ usePathname: pathname }));
vi.mock("next/font/google", () => ({
  Instrument_Sans: () => ({ variable: "sans" }),
}));
vi.mock("@/containers/theme-context", () => ({
  useTheme: () => ({ theme: "light", toggleTheme }),
}));

const NOTE: Partial<Note> = {
  slug: "a",
  title: "A",
  tags: [],
  section: "Glossary",
};

const renderLayout = () => render(<BlogLayout>content</BlogLayout>);
const site = () => within(screen.getByRole("navigation", { name: "Site" }));

beforeEach(() => {
  getNotes.mockReturnValue([]);
  pathname.mockReturnValue("/blog");
});

describe("BlogLayout", () => {
  it("shows the identity linking home and the site nav with Blog active", () => {
    renderLayout();

    expect(screen.getByRole("link", { name: /Kelson Qu/ })).toHaveAttribute(
      "href",
      "/",
    );
    expect(site().getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(site().getByRole("link", { name: "Blog" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("puts the skip link to the list before everything else", () => {
    renderLayout();
    const [first] = screen.getAllByRole("link");
    expect(first).toHaveAccessibleName("Skip to notes");
    expect(first).toHaveAttribute("href", "#index-notes");
  });

  it("offers search from every page but the index, which has the field", () => {
    const { unmount } = renderLayout();
    expect(screen.queryByRole("link", { name: "Search" })).toBeNull();
    unmount();

    pathname.mockReturnValue("/blog/a");
    renderLayout();
    expect(site().getByRole("link", { name: "Search" })).toHaveAttribute(
      "href",
      "/blog?q=",
    );
  });

  it("links a page to its Chinese twin, and leaves the link out when there is none", () => {
    getNotes.mockImplementation(({ locale } = {}) =>
      locale === "zh-Hans" ? [NOTE] : [NOTE, { ...NOTE, slug: "only-en" }],
    );
    pathname.mockReturnValue("/blog/a");
    const { unmount } = renderLayout();
    expect(site().getByRole("link", { name: "中文" })).toHaveAttribute(
      "href",
      "/blog/zh/a",
    );
    unmount();

    pathname.mockReturnValue("/blog/only-en");
    renderLayout();
    expect(screen.queryByRole("link", { name: "中文" })).toBeNull();
  });

  it("switches the theme from the top bar", () => {
    renderLayout();
    fireEvent.click(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );
    expect(toggleTheme).toHaveBeenCalledOnce();
  });
});
