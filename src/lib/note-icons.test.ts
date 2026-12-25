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

  it.each([
    ["Independent review findings", "独立审查拦下的问题", "review"],
    ["Integration and release", "集成与发布", "release"],
    ["fd — finding files", "fd 文件搜索", "search"],
    ["Wrong turn: one missing pathspec", "弯路：自动补救", "back"],
    ["Recovery and undo", "恢复与撤销", "back"],
  ])("reads the topic of %s and %s from its words", (en, zh, icon) => {
    expect(headingIcon(en, "Cheatsheets")).toBe(icon);
    expect(headingIcon(zh, "Cheatsheets")).toBe(icon);
  });

  it.each([
    ["Self-hosted CI and fail-safe routing", "自托管 CI 与回退路由", "server"],
    ["Hooks and guards", "Hook 与 guard", "guard"],
    ["Declared config vs config in effect", "声明的配置与生效的配置", "config"],
    ["Opposite lock order", "相反的加锁顺序", "lock"],
    ["Durations before and after", "前后耗时", "speed"],
    ["Before and after the fix", "修复前后验证", "verify"],
    ["Art as code", "代码化配图", "image"],
    ["Links to held-back notes", "指向扣住笔记的链接", "hidden"],
  ])("reads a map's and a one-off heading: %s and %s", (en, zh, icon) => {
    expect(headingIcon(en, "Maps")).toBe(icon);
    expect(headingIcon(zh, "Maps")).toBe(icon);
  });

  it("gives any other heading no icon, and a cheatsheet's a terminal", () => {
    expect(headingIcon("Who was in the room", "Maps")).toBeNull();
    expect(headingIcon("其他")).toBeNull();
    expect(headingIcon("其他", "Cheatsheets")).toBe("terminal");
  });
});
