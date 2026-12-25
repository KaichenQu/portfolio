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
  Source_Serif_4: () => ({ variable: "serif" }),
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

  it("drops the explorer when there are no notes", () => {
    renderLayout();
    expect(
      screen.queryByRole("navigation", { name: "DevLog notes" }),
    ).not.toBeInTheDocument();
  });

  it("puts the explorer in the top bar otherwise", () => {
    getNotes.mockReturnValue([NOTE]);
    renderLayout();
    expect(
      within(screen.getByRole("banner")).getByRole("navigation", {
        name: "DevLog notes",
      }),
    ).toBeInTheDocument();
  });

  it("opens the explorer on its filter and closes it with Escape", () => {
    getNotes.mockReturnValue([NOTE]);
    renderLayout();
    const button = screen.getByRole("button", { name: "Browse notes" });
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("searchbox")).toHaveFocus();

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("links a page to its Chinese twin, and leaves the link out when there is none", () => {
    getNotes.mockImplementation(({ locale } = {}) =>
      locale === "zh-Hans" ? [NOTE] : [NOTE, { ...NOTE, slug: "only-en" }],
    );
    pathname.mockReturnValue("/blog/a");
    const { unmount } = renderLayout();
    expect(site().getByRole("link", { name: "简体中文" })).toHaveAttribute(
      "href",
      "/blog/zh/a",
    );
    unmount();

    pathname.mockReturnValue("/blog/only-en");
    renderLayout();
    expect(screen.queryByRole("link", { name: "简体中文" })).toBeNull();
  });

  it("switches the theme from the top bar", () => {
    renderLayout();
    fireEvent.click(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );
    expect(toggleTheme).toHaveBeenCalledOnce();
  });
});
