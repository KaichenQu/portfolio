import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const setActiveSection = vi.fn();
let timeOfLastClick = 0;
vi.mock("../containers/active-section", () => ({
  useActiveSectionContext: () => ({ setActiveSection, timeOfLastClick }),
}));

import { useActiveSection } from "./useInView";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2025-01-01T00:00:10Z"));
  setActiveSection.mockClear();
  timeOfLastClick = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useActiveSection", () => {
  // An 800px viewport over a 4000px page: the line runs from 160 to 560.
  const TOPS = { about: 200, projects: 500, contact: 3500 };
  const IDS = Object.keys(TOPS);

  const at = (scrollY: number) => {
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("scrollY", scrollY);
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(4000);
    document.body.innerHTML = IDS.map((id) => `<section id="${id}"></section>`).join("");
    for (const [id, top] of Object.entries(TOPS))
      document.getElementById(id)!.getBoundingClientRect = () => ({ top: top - scrollY }) as DOMRect;
    renderHook(() => useActiveSection(IDS));
  };

  it.each([
    [0, "/#about"], // nothing has reached the line yet
    [150, "/#about"],
    [436, "/#projects"], // a click on Projects stops 64px above it
    [2700, "/#projects"], // Contact is on screen, below the line
    [3200, "/#contact"], // the end of the page, Contact 300px down
  ])("at %i marks %s", (scrollY, expected) => {
    at(scrollY);
    expect(setActiveSection).toHaveBeenLastCalledWith(expected);
  });

  it("leaves a fresh click alone", () => {
    timeOfLastClick = Date.now();
    at(3200);
    expect(setActiveSection).not.toHaveBeenCalled();
  });
});
