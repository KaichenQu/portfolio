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

// First match wins: the standard case headings, then words that name what a one-off heading is about.
const HEADINGS = [
  [/\bwrong turns?\b|弯路/i, "back"],
  [/^(observed )?symptoms?$|^现象$/i, "pulse"],
  [/^reproduction$|^复现$/i, "repeat"],
  [/^investigation timeline\b|^排查(过程|经过|要点)$/i, "timeline"],
  [/^root cause$|^根因$/i, "target"],
  [/^fix$|^修复$/i, "wrench"],
  [/^lessons\b|^(经验|教训)/i, "lightbulb"],
  // Only this one is "link": devlog.ts reads the section under it as the related notes.
  [/^related$|^相关(笔记)?$/i, "link"],
  [/^background and constraints$|^背景与约束$/i, "background"],
  [/^(candidate options|options considered)\b|候选方案$/i, "options"],
  [/^decision$|^决定$/i, "decision"],
  [/^module (breakdown|split)\b|^模块(划分|拆分)/i, "modules"],
  [/^data flow$|^数据流$/i, "flow"],
  [/^(out of scope|not done)\b|^(范围之外|未做|不做)/i, "excluded"],
  [/^(when to use|trigger scenario)$|^适用场景$/i, "signpost"],
  [/^(how|procedure)$|^做法$/i, "steps"],
  [/^(why it works|underlying mechanism)$|^原理$/i, "mechanism"],
  [/^caveats\b|^注意与反例$/i, "alert"],
  [/^source cases$|^来源案例$/i, "folder"],
  [
    /\b(verification|baseline|check|proving)\b|^before and after\b|验证|核对/i,
    "verify",
  ],
  [/\breviews?\b|审查|评审/i, "review"],
  [/\b(release|deploy|integration|publish)|发布|部署|集成/i, "release"],
  [
    /\b(find|found|search|locating|introduced|opaque)|^research\b|发现|^调研|搜索|排查|引入者|收窄|引发|原因/i,
    "search",
  ],
  [/\bundo\b|撤销/i, "back"],
  [/\bbugs?\b|\bregression\b|回归/i, "bug"],
  [/^terms$|^术语$/i, "book"],
  [/^implementation$|^实现$/i, "code"],
  [/^(result|end state)$|^(结果|最终状态)$/i, "result"],
  [/^open (points|items)$|^(未决事项|遗留问题)$/i, "open"],
  [/\b(outage|traps?)\b|故障|陷阱/i, "alert"],
  [/\b(vendored|kit)\b/i, "package"],
  [/\btracker\b|看板/i, "board"],
  [/\b(ownership|multi-agent)\b|归属|多 agent/i, "people"],
  [/\b(guards?|guardrails|gates?)\b|关卡|约束|分级/i, "guard"],
  [/\bconfig\b|\bdotfiles?\b|配置/i, "config"],
  [/\b(locks?|pools)\b|加锁|死锁/i, "lock"],
  [/\b(durations|budget|initial load)\b|耗时|预算|加载/i, "speed"],
  [/\b(sqlite|store|cached?|persisted)\b|存储|缓存|持久/i, "sql"],
  [/\bfix(es)?\b|修复/i, "wrench"],
  [/\bshell\b/i, "terminal"],
  [/\b(ci|linux|ssh)\b/i, "server"],
  [/\btests?\b|测试/i, "test"],
  [/\bbrowsers?\b|浏览器/i, "browser"],
  [/\bcloud\b|云资源/i, "cloud"],
  [/\b(llm|context)\b|上下文/i, "bot"],
  [/\b(workflows|pipeline)\b|流程/i, "flow"],
  [/\bcopies\b|拷贝/i, "copy"],
  [/\b(screenshots|art)\b|截图|配图/i, "image"],
  [/\bdesign\b|设计/i, "compass"],
  [/\bvisible\b|显性/i, "visible"],
  [/\b(sensitivity|held-back)\b|敏感|扣住/i, "hidden"],
  [/\btable\b|阶段表/i, "table"],
  [/\blifecycle\b|生命周期/i, "repeat"],
  [/\bisolat(ion|ing)\b|隔离/i, "isolation"],
  [/\bchanges\b|改动/i, "change"],
] as const satisfies readonly (readonly [RegExp, string])[];

export type NoteIcon =
  | (typeof SECTION_ICON)[Section]
  | (typeof HEADINGS)[number][1]
  | "log"
  | "quote"
  | "text"
  | "check";

/** The icon a heading's words call for, in either language; none when they call for nothing. */
export function headingIcon(text: string, section?: Section): NoteIcon | null {
  return (
    HEADINGS.find(([re]) => re.test(text.trim()))?.[1] ??
    (section === "Cheatsheets" ? "terminal" : null)
  );
}

/** The id of an icon's `<symbol>` in the page's sprite. */
export const iconId = (icon: NoteIcon) => `note-icon-${icon}`;
