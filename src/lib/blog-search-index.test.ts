import { describe, expect, it, vi } from "vitest";
import { searchIndex } from "./blog-search-index";

vi.mock("./devlog", () => {
  const note = (title: string) => ({
    slug: "pump",
    title,
    section: "Debug cases",
    aliases: [],
    tags: [],
    summary: "",
  });
  return {
    getNotes: ({ locale }: { locale: string }) => [
      note(locale === "zh-Hans" ? "水泵故障" : "Pump failure"),
    ],
    getSearchBodies: ({ locale }: { locale: string }) => ({
      pump: `body ${locale}`,
    }),
  };
});

describe("searchIndex", () => {
  it("serves an edition's notes with section, body and the twin's names", () => {
    expect(searchIndex("zh-Hans")).toEqual([
      {
        slug: "pump",
        title: "水泵故障",
        section: "Debug cases",
        aliases: [],
        tags: [],
        summary: "",
        body: "body zh-Hans",
        alt: { title: "Pump failure", aliases: [] },
      },
    ]);
  });
});
