import { describe, expect, it } from "vitest";
import { headingIcon } from "./note-icons";

describe("headingIcon", () => {
  it.each([
    ["Symptom", "现象", "pulse"],
    ["Observed symptoms", "现象", "pulse"],
    ["Reproduction", "复现", "repeat"],
    ["Investigation timeline", "排查过程", "timeline"],
    ["Root cause", "根因", "target"],
    ["Fix", "修复", "wrench"],
    ["Lessons and small tricks", "经验与小技巧", "lightbulb"],
    ["Related", "相关", "link"],
    ["Background and constraints", "背景与约束", "background"],
    ["Candidate options", "候选方案", "options"],
    ["Decision", "决定", "decision"],
    ["Module breakdown", "模块划分", "modules"],
    ["Data flow", "数据流", "flow"],
    ["Out of scope (YAGNI)", "范围之外（YAGNI）", "excluded"],
    ["Setup and wrong turns", "启动与弯路", "back"],
    ["Verification", "验证", "verify"],
  ])("gives %s and %s the same icon", (en, zh, icon) => {
    expect(headingIcon(en)).toBe(icon);
    expect(headingIcon(zh)).toBe(icon);
  });

  it("falls back to the neutral icon for any other heading", () => {
    expect(headingIcon("Before and after the fix")).toBe("section");
    expect(headingIcon("暂存陷阱")).toBe("section");
  });
});
