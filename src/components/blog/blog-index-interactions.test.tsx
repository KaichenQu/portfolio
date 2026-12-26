import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import NextLink from "next/link";
import BlogIndexInteractions from "./blog-index-interactions";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

const press = (key: string) =>
  fireEvent.keyDown(document.activeElement!, { key });
const field = () => screen.getByRole("searchbox");
const row = (name: string) => screen.getByRole("link", { name });

beforeEach(() => {
  // jsdom has no layout: everything outside a `hidden` ancestor counts as rendered.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (
    this: Element,
  ) {
    return (this.closest("[hidden]") ? [] : [{}]) as unknown as DOMRectList;
  });
  Element.prototype.scrollIntoView = vi.fn();
  render(
    <>
      <main data-blog-index>
        <form data-search>
          <input type="search" />
        </form>
        <NextLink href="/blog/one" data-row-link>
          One
        </NextLink>
        <div hidden>
          <NextLink href="/blog/gone" data-row-link>
            Gone
          </NextLink>
        </div>
        <details>
          <NextLink href="/blog/folded" data-row-link>
            Folded
          </NextLink>
        </details>
        <NextLink href="/blog/two" data-row-link>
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
  it("focuses the search field with /", () => {
    press("/");
    expect(field()).toHaveFocus();
  });

  it("walks the shown rows with j and k", () => {
    press("j");
    expect(row("One")).toHaveFocus();
    press("j");
    expect(row("Two")).toHaveFocus();
    press("k");
    expect(row("One")).toHaveFocus();
  });

  it("walks on from a focused line between rows, not from the top", () => {
    const rows = [
      ...document.querySelectorAll<HTMLAnchorElement>("[data-row-link]"),
    ].filter(
      (a) => !a.closest("details:not([open])") && a.getClientRects().length,
    );
    const line = document.createElement("button");
    rows[0].after(line);
    line.focus();
    press("j");
    expect(document.activeElement).toBe(rows[1]);
    line.focus();
    press("k");
    expect(document.activeElement).toBe(rows[0]);
    line.remove();
  });

  it("leaves the keys to the field while the reader types in it", () => {
    field().focus();
    for (const key of ["/", "j", "k"]) {
      // fireEvent returns false when the handler called preventDefault.
      expect(press(key)).toBe(true);
      expect(field()).toHaveFocus();
    }
  });
});
