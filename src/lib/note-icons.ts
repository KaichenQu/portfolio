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

// Only the headings devlog.ts reads a list under: marked items, numbered steps or related notes.
// First match wins.
const HEADINGS = [
  [/^reproduction$|^复现$/i, "repeat"],
  [/^investigation timeline\b|^排查(过程|经过|要点)$/i, "timeline"],
  [/^lessons\b|^(经验|教训)/i, "lightbulb"],
  // devlog.ts reads the section under a "link" heading as the related notes.
  [/^related$|^相关(笔记)?$/i, "link"],
  [/^data flow$|^数据流$/i, "flow"],
  [/^(out of scope|not done)\b|^(范围之外|未做|不做)/i, "excluded"],
  [/^(how|procedure)$|^做法$/i, "steps"],
  // 验证流程 is how a fix was checked, not a sequence to number.
  [/\b(workflows|pipeline)\b|(?<!验证)流程/i, "flow"],
  [/\blifecycle\b|生命周期/i, "repeat"],
] as const satisfies readonly (readonly [RegExp, string])[];

export type NoteIcon =
  | (typeof SECTION_ICON)[Section]
  | (typeof HEADINGS)[number][1]
  // Code blocks, quotes and a lesson's parts.
  | "check"
  | "code"
  | "copy"
  | "folder"
  | "log"
  | "quote"
  | "sql"
  | "target"
  | "terminal"
  | "text";

/** What the list under a heading is, told from its words in either language. */
export function headingIcon(text: string): NoteIcon | null {
  return HEADINGS.find(([re]) => re.test(text.trim()))?.[1] ?? null;
}

/** The id of an icon's `<symbol>` in the page's sprite. */
export const iconId = (icon: NoteIcon) => `note-icon-${icon}`;
