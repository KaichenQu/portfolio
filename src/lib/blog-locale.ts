import type { Section } from "./devlog";

export type BlogLocale = "en" | "zh-Hans";

export function blogPath(locale: BlogLocale, suffix = "") {
  return (locale === "zh-Hans" ? "/blog/zh" : "/blog") + suffix;
}

const ZH_SECTIONS: Record<Section, string> = {
  Maps: "知识地图",
  "Debug cases": "排错案例",
  "Design cases": "设计案例",
  Techniques: "技术",
  Lessons: "教训",
  Cheatsheets: "速查",
  Glossary: "术语",
};

export function sectionLabel(section: Section, locale: BlogLocale) {
  return locale === "zh-Hans" ? ZH_SECTIONS[section] : section;
}

/** One note's section, in the singular. */
export function kindLabel(section: Section, locale: BlogLocale) {
  return sectionLabel(section, locale).replace(/s$/, "");
}

export function readingTime(minutes: number, locale: BlogLocale) {
  return locale === "zh-Hans"
    ? `阅读约 ${minutes} 分钟`
    : `${minutes} min read`;
}

const STATUS: Record<string, { en: string; "zh-Hans": string }> = {
  solved: { en: "Solved", "zh-Hans": "已解决" },
  open: { en: "Open", "zh-Hans": "待解决" },
  wip: { en: "In progress", "zh-Hans": "进行中" },
};

export function statusLabel(status: string, locale: BlogLocale) {
  return STATUS[status]?.[locale] ?? status;
}

export function noteCount(count: number, locale: BlogLocale) {
  return locale === "zh-Hans"
    ? `${count} 篇笔记`
    : `${count} ${count === 1 ? "note" : "notes"}`;
}

export function redactedLabel(locale: BlogLocale) {
  return locale === "zh-Hans" ? "已遮盖" : "redacted";
}
