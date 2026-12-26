import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import NextLink from "next/link";
import BlogIndexInteractions from "./blog-index-interactions";
import Explorer from "./explorer";

vi.mock("next/navigation", () => ({
  usePathname: () => "/blog",
  useSearchParams: () => new URLSearchParams(),
}));

const press = (key: string) =>
  fireEvent.keyDown(document.activeElement!, { key });
const toggle = () => screen.getByRole("button", { name: "Browse notes" });
const row = (name: string) => screen.getByRole("link", { name });

beforeEach(() => {
  // jsdom has no layout: everything outside a `hidden` ancestor counts as rendered.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (
    this: Element,
  ) {
    return (this.closest(".hidden") ? [] : [{}]) as unknown as DOMRectList;
  });
  Element.prototype.scrollIntoView = vi.fn();
  render(
    <>
      <Explorer
        groups={[
          {
            section: "Glossary",
            notes: [
              {
                slug: "etag",
                title: "ETag",
                tags: [],
                aliases: [],
                summary: "",
              },
            ],
          },
        ]}
      />
      <main data-blog-index>
        <NextLink href="/blog/one" data-case-link>
          One
        </NextLink>
        <NextLink href="/blog/two" data-case-link>
          Two
        </NextLink>
      </main>
      <BlogIndexInteractions />
    </>,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("BlogIndexInteractions", () => {
  it("opens the explorer on its filter with /", async () => {
    press("/");
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveFocus());
  });

  it("walks the cases with j and k", () => {
    press("j");
    expect(row("One")).toHaveFocus();
    press("j");
    expect(row("Two")).toHaveFocus();
    press("k");
    expect(row("One")).toHaveFocus();
  });

  it("keeps the keys working after Escape returns focus to the explorer button", async () => {
    const escape = async () => {
      press("/");
      await waitFor(() => expect(screen.getByRole("searchbox")).toHaveFocus());
      press("Escape");
      expect(toggle()).toHaveFocus();
      expect(toggle()).toHaveAttribute("aria-expanded", "false");
    };
    await escape();
    await escape();
    press("j");
    expect(row("One")).toHaveFocus();
    await escape();
    press("k");
    expect(row("Two")).toHaveFocus();
  });

  it("leaves the keys to the filter while the reader types in it", () => {
    fireEvent.click(toggle());
    for (const key of ["/", "j", "k"]) {
      // fireEvent returns false when the handler called preventDefault.
      expect(press(key)).toBe(true);
      expect(screen.getByRole("searchbox")).toHaveFocus();
    }
  });
});
