import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

const setActiveSection = vi.fn();
let timeOfLastClick = 0;
vi.mock("../containers/active-section", () => ({
  useActiveSectionContext: () => ({ setActiveSection, timeOfLastClick }),
}));

import { useActiveSection, useSectionInView } from "./useInView";

type IOCallback = (entries: { isIntersecting: boolean }[]) => void;
let observe: ReturnType<typeof vi.fn>;
let disconnect: ReturnType<typeof vi.fn>;
let lastCallback: IOCallback;
let lastOptions: IntersectionObserverInit | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2025-01-01T00:00:10Z"));
  setActiveSection.mockClear();
  timeOfLastClick = 0;
  observe = vi.fn();
  disconnect = vi.fn();
  globalThis.IntersectionObserver = class {
    constructor(cb: IOCallback, options?: IntersectionObserverInit) {
      lastCallback = cb;
      lastOptions = options;
    }
    observe = observe;
    disconnect = disconnect;
  } as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  vi.useRealTimers();
});

function mount(sectionName = "/#about", threshold?: number) {
  const hook = renderHook(() => useSectionInView(sectionName, threshold));
  const el = document.createElement("section");
  act(() => hook.result.current.ref(el));
  return { ...hook, el };
}

describe("useSectionInView", () => {
  it("observes the ref'd element with the given threshold", () => {
    const { el } = mount("/#about", 0.5);

    expect(observe).toHaveBeenCalledWith(el);
    expect(lastOptions).toEqual({ threshold: 0.5 });
  });

  it("defaults the threshold to 0.75", () => {
    mount();

    expect(lastOptions).toEqual({ threshold: 0.75 });
  });

  it("sets the active section when in view and the last click was over 1s ago", () => {
    mount();
    act(() => lastCallback([{ isIntersecting: true }]));

    expect(setActiveSection).toHaveBeenCalledWith("/#about");
  });

  it("does nothing when not in view", () => {
    mount();
    act(() => lastCallback([{ isIntersecting: false }]));

    expect(setActiveSection).not.toHaveBeenCalled();
  });

  it("does nothing when the last click was 1s ago or less", () => {
    timeOfLastClick = Date.now() - 1000;
    mount();
    act(() => lastCallback([{ isIntersecting: true }]));

    expect(setActiveSection).not.toHaveBeenCalled();
  });

  it("disconnects the observer on unmount", () => {
    const { unmount } = mount();
    unmount();

    expect(disconnect).toHaveBeenCalled();
  });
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
