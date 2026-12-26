import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { THEME_SCRIPT } from "@/lib/theme-script";
import ThemeContextProvider, { useTheme } from "./theme-context";

function mockMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches,
      media: "(prefers-color-scheme: dark)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      onchange: null,
      dispatchEvent: vi.fn(),
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  mockMatchMedia(true);
});

describe("useTheme", () => {
  it("throws when used outside of the provider", () => {
    expect(() => renderHook(() => useTheme())).toThrow(
      /must be used within a ThemeContextProvider/,
    );
  });
});

describe("ThemeContextProvider", () => {
  it.each([
    ["light", true, "light"],
    ["dark", false, "dark"],
    [null, true, "dark"],
    [null, false, "light"],
  ])(
    "saved %s, system dark %s: %s from the head script on, and nothing is written",
    (saved, systemDark, expected) => {
      if (saved) localStorage.setItem("theme", saved);
      mockMatchMedia(systemDark);
      const root = document.documentElement;

      new Function(THEME_SCRIPT)();
      expect(root.classList.contains("dark")).toBe(expected === "dark");

      // Any class change while React mounts would be a flash.
      const observer = new MutationObserver(() => {});
      observer.observe(root, { attributes: true });
      const { result } = renderHook(() => useTheme(), { wrapper: ThemeContextProvider });

      expect(result.current.theme).toBe(expected);
      expect(observer.takeRecords()).toHaveLength(0);
      expect(localStorage.getItem("theme")).toBe(saved);
      observer.disconnect();
    },
  );

  it("toggleTheme flips the theme, the 'dark' class and the persisted value", () => {
    localStorage.setItem("theme", "light");
    const { result } = renderHook(() => useTheme(), { wrapper: ThemeContextProvider });

    act(() => result.current.toggleTheme());

    expect(result.current.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("theme")).toBe("dark");

    act(() => result.current.toggleTheme());

    expect(result.current.theme).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("theme")).toBe("light");
  });

  it("toggles even when the choice cannot be stored", () => {
    const { result } = renderHook(() => useTheme(), { wrapper: ThemeContextProvider });
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    });

    act(() => result.current.toggleTheme());
    vi.unstubAllGlobals();

    expect(result.current.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
