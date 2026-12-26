import { describe, expect, it } from "vitest";
import { searchNotes, searchTerms, type SearchDoc } from "./blog-search";

const doc = (slug: string, over: Partial<SearchDoc> = {}): SearchDoc => ({
  slug,
  title: slug,
  aliases: [],
  tags: [],
  summary: "",
  ...over,
});
const slugs = (docs: SearchDoc[], q: string, bodies?: Record<string, string>) =>
  searchNotes(docs, q, bodies).map((r) => r.slug);

describe("searchTerms", () => {
  it("splits Latin words and takes two-character grams of Chinese runs", () => {
    expect(searchTerms("CI deadlock, ci")).toEqual(["ci", "deadlock"]);
    expect(searchTerms("自托管runner 跑")).toEqual([
      "自托",
      "托管",
      "runner",
      "跑",
    ]);
    expect(searchTerms("  (+*) ")).toEqual([]);
  });
});

describe("searchNotes", () => {
  it("ranks by the field that was hit: names, tags, slug, summary, body", () => {
    const docs = [
      doc("e"),
      doc("d", { summary: "a deadlock" }),
      doc("deadlock-c", { title: "C" }),
      doc("b", { tags: ["deadlock"] }),
      doc("a", { aliases: ["CI deadlock"] }),
      doc("none"),
    ];
    expect(slugs(docs, "DEADLOCK", { e: "one deadlock" })).toEqual([
      "a",
      "b",
      "deadlock-c",
      "d",
      "e",
    ]);
  });

  it("puts notes matching every term before stronger partial ones, ties newest first", () => {
    const docs = [
      doc("partial", { title: "retry retry" }),
      doc("old", { date: "2026-01-01" }),
      doc("new", { date: "2026-02-01" }),
    ];
    const bodies = { old: "retry button", new: "retry button" };
    expect(slugs(docs, "retry button", bodies)).toEqual([
      "new",
      "old",
      "partial",
    ]);
  });

  it("matches word starts, and short words only whole", () => {
    const docs = [doc("x", { title: "Change hooks in CircleCI" })];
    expect(slugs(docs, "hook")).toEqual(["x"]);
    expect(slugs(docs, "hang")).toEqual([]);
    expect(slugs(docs, "ci")).toEqual([]);
  });

  it("finds a note by the other edition's alias across missing spaces", () => {
    const docs = [
      doc("x", { alt: { title: "迁移测试死锁", aliases: ["定时任务没有跑"] } }),
    ];
    expect(searchNotes(docs, "定时任务没跑")).toEqual([
      { slug: "x", snippet: "定时任务没有跑" },
    ]);
  });

  it("shows why only when the title does not", () => {
    const docs = [doc("x", { title: "Cache goes stale" })];
    expect(searchNotes(docs, "cache stale")[0].snippet).toBeUndefined();
    const body = `${"lead ".repeat(20)}the etag never changes ${"tail ".repeat(20)}`;
    const [hit] = searchNotes(docs, "etag", { x: body });
    expect(hit.snippet).toContain("etag never changes");
    expect(hit.snippet).toMatch(/^….*…$/);
  });
});

describe("snippets", () => {
  it("start and end between Latin words", () => {
    const body = `${"alpha ".repeat(10)}needle ${"omega ".repeat(20)}`;
    const [{ snippet }] = searchNotes([doc("a")], "needle", { a: body });
    expect(snippet).toMatch(/^…alpha( alpha)* needle( omega)+…$/);
  });
});
