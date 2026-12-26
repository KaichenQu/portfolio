import fs from "fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import ActiveSectionContextProvider from "@/containers/active-section";
import Page from "./page";

const html = (files?: string[]) => {
  if (files) vi.spyOn(fs, "readdirSync").mockReturnValue(files as never);
  return renderToString(
    <ActiveSectionContextProvider>
      <Page />
    </ActiveSectionContextProvider>,
  );
};
const resumeLinks = (page: string) =>
  [...page.matchAll(/href="(\/resume\/[^"]*)"/g)].map((m) => m[1]);

afterEach(() => vi.restoreAllMocks());

describe("Page", () => {
  it("links whatever PDF is in public/resume from the server HTML on", () => {
    // The sidebar icon, Download in About, and the card in Contact.
    expect(resumeLinks(html([".gitkeep", "New CV #2.pdf"]))).toEqual(
      Array(3).fill("/resume/New%20CV%20%232.pdf"),
    );
  });

  it("finds one in the repository's folder", () => {
    expect(resumeLinks(html())).toHaveLength(3);
  });

  it("offers no resume when the folder has no PDF", () => {
    const page = html([".gitkeep"]);
    expect(resumeLinks(page)).toEqual([]);
    expect(page).not.toMatch(/>View<|Download|View My Resume/);
    expect(page).toContain("Drop a message");
  });
});
