import { describe, expect, it } from "vitest";
import { headingIcon } from "./note-icons";

describe("headingIcon", () => {
  it.each([
    ["Reproduction", "复现", "repeat"],
    ["Investigation timeline", "排查过程", "timeline"],
    ["Lessons and small tricks", "经验与小技巧", "lightbulb"],
    ["Related", "相关", "link"],
    ["Data flow", "数据流", "flow"],
    ["Out of scope (YAGNI)", "范围之外（YAGNI）", "excluded"],
    ["Procedure", "做法", "steps"],
    ["The release pipeline", "发布流程", "flow"],
    ["Token lifecycle", "令牌的生命周期", "repeat"],
  ])("gives %s and %s the same icon", (en, zh, icon) => {
    expect(headingIcon(en)).toBe(icon);
    expect(headingIcon(zh)).toBe(icon);
  });

  it("gives any other heading no icon", () => {
    expect(headingIcon("Who was in the room")).toBeNull();
    expect(headingIcon("其他")).toBeNull();
    expect(headingIcon("验证流程")).toBeNull();
  });
});
