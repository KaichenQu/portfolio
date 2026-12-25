import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import ActiveSectionContextProvider from "@/containers/active-section";
import SidebarNav from "./sidebar-nav";

const ITEMS = [
  ["About", "#about"],
  ["Projects", "#projects"],
  ["Experience", "#experience"],
  ["Skills", "#skills"],
  ["Contact", "#contact"],
  ["Blog", "/blog"],
];

const renderNav = (active: string) =>
  render(
    <ActiveSectionContextProvider>
      <SidebarNav active={active} />
    </ActiveSectionContextProvider>,
  );

describe("SidebarNav", () => {
  it("marks only the item it is told is active", () => {
    renderNav("/blog");

    for (const [label] of ITEMS) {
      const link = screen.getByRole("link", { name: label });
      if (label === "Blog")
        expect(link).toHaveAttribute("aria-current", "true");
      else expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("renders the six items in order with in-page anchors for the sections", () => {
    renderNav("/#skills");

    const items = screen.getAllByRole("link");
    expect(items.map((a) => [a.textContent, a.getAttribute("href")])).toEqual(
      ITEMS,
    );
    expect(screen.getByRole("link", { name: "Skills" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });
});
