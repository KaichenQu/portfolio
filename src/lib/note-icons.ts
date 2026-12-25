import type { Section } from "./devlog";

/** Which icon stands for each section; `ICONS` in components/blog/note-icons.tsx draws them. */
export const SECTION_ICON = {
  Maps: "map",
  "Debug cases": "bug",
  "Design cases": "compass",
  Techniques: "wrench",
  Lessons: "lightbulb",
  Cheatsheets: "notebook",
  Glossary: "book",
} as const satisfies Record<Section, string>;

// First match wins, so "Setup and wrong turns" is tested before anything broader.
const HEADINGS = [
  [/wrong turns$|弯路$/i, "back"],
  [/^(observed )?symptoms?$|^现象$/i, "pulse"],
  [/^reproduction$|^复现$/i, "repeat"],
  [/^investigation timeline$|^排查过程$/i, "timeline"],
  [/^root cause$|^根因$/i, "target"],
  [/^fix$|^修复$/i, "wrench"],
  [/^lessons\b|^(经验|教训)/i, "lightbulb"],
  [/^related$|^相关(笔记)?$/i, "link"],
  [/^background and constraints$|^背景与约束$/i, "background"],
  [/^(candidate options|options considered)$|^候选方案$/i, "options"],
  [/^decision$|^决定$/i, "decision"],
  [/^module (breakdown|split)$|^模块划分$/i, "modules"],
  [/^data flow$|^数据流$/i, "flow"],
  [/^(out of scope|not done)\b|^(范围之外|未做事项|不做)/i, "excluded"],
  [/^verification$|^验证$/i, "verify"],
  [/^(when to use|trigger scenario)$|^适用场景$/i, "signpost"],
  [/^(how|procedure)$|^做法$/i, "steps"],
  [/^(why it works|underlying mechanism)$|^原理$/i, "mechanism"],
  [/^caveats\b|^注意与反例$/i, "alert"],
  [/^source cases$|^来源案例$/i, "folder"],
] as const satisfies readonly (readonly [RegExp, string])[];

export type NoteIcon =
  | (typeof SECTION_ICON)[Section]
  | (typeof HEADINGS)[number][1]
  | "section"
  | "terminal"
  | "code"
  | "quote";

/** The icon for a standard case heading in either language, else the neutral "section". */
export function headingIcon(text: string): NoteIcon {
  return HEADINGS.find(([re]) => re.test(text.trim()))?.[1] ?? "section";
}

/** The id of an icon's `<symbol>` in the page's sprite. */
export const iconId = (icon: NoteIcon) => `note-icon-${icon}`;
