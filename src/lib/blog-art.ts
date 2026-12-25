import type { ArtName } from "@/components/blog/art";
import type { Note } from "./devlog";

export type ArtHue = "blue" | "teal" | "red" | "leaf";
export type Art = { name: ArtName; hue: ArtHue };

const HUES: ArtHue[] = ["blue", "teal", "red", "leaf"];

/** Drawings made for one note; no other note gets them. */
const PINNED: Record<string, Art> = {
  "2026-12-21-local-pre-push-gate-fails-under-load-on-two-frontend-tests": {
    name: "gate",
    hue: "blue",
  },
  "2026-12-20-agent-stages-bound-to-tracker-status-and-a-fable-advisor": {
    name: "stages",
    hue: "teal",
  },
  "2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci": {
    name: "locks",
    hue: "red",
  },
  "2026-12-20-shared-inventory-skips-new-tasks-after-sample-bytes-changed": {
    name: "crates",
    hue: "leaf",
  },
  "2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue": {
    name: "buoy",
    hue: "blue",
  },
  "2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits": {
    name: "desk",
    hue: "teal",
  },
  "2026-11-21-acceptance-gates-for-a-delegated-ui-redesign": {
    name: "lens",
    hue: "red",
  },
  "2026-11-09-publishing-a-private-notebook-with-redaction-at-sync": {
    name: "redact",
    hue: "leaf",
  },
  "2026-11-05-requests-hang-then-fail-in-500-batches": {
    name: "rope",
    hue: "blue",
  },
};

/** Words, from a note's tags or slug, that a drawing stands for. */
const SUBJECTS: [ArtName, string][] = [
  ["branch", "git worktree worktrees bisect pr mr cl monorepo ast"],
  ["bulb", "poc rca yagni"],
  ["chest", "cache cached redis store"],
  ["clock", "cron retry timing mttr jit ttl"],
  ["cloud", "aws lambda deploy vps"],
  ["container", "docker orbstack self-hosted-runner monorepo"],
  ["database", "db sqlite postgres migrations alembic sqlalchemy data"],
  ["document", "openapi context-engineering log rfc adr"],
  ["funnel", "triage gc whitespace-trimming grep prefix"],
  ["gauge", "performance p99 capacity slo sli load"],
  ["hook", "hooks"],
  ["hourglass", "rate-limit pending ttl lease wip"],
  ["key", "auth jwt oidc ssh sas token age encryption idempotency"],
  ["ladder", "recovery mvp wip systematic"],
  ["layers", "three css r3f refactoring"],
  ["letter", "lark ptal lgtm cl"],
  ["lock", "security privacy secrets sandbox"],
  ["loupe", "search review regression nit locating"],
  ["map", "moc"],
  ["network", "network dns multi-agent icp"],
  ["pipeline", "ci ci-cd github-actions pipefail"],
  ["plug", "mcp newapi third-party-api"],
  ["puzzle", "react protocol module dom"],
  ["queue", "concurrency admission rate-limit"],
  ["robotarm", "claude-code automation agent llm"],
  ["scales", "verification sla unifying"],
  ["shield", "guard fail2ban lint-staged"],
  ["signpost", "config chezmoi seo"],
  ["toggle", "frontend-state"],
  ["telescope", "tradingview seo llm"],
  ["terminal", "shell cli tooling system"],
  ["testtube", "testing tdd e2e repro playwright vitest reproduce"],
  ["browser", "frontend spa css"],
];

/** For a note whose tags and slug name no subject above. */
const FALLBACK: Record<Note["section"], ArtName[]> = {
  Maps: ["map"],
  "Debug cases": ["bug", "loupe", "telescope"],
  "Design cases": ["compass", "puzzle", "scales"],
  Techniques: ["spanner", "bug", "loupe", "compass"],
  Lessons: ["bulb", "signpost", "shield"],
  Cheatsheets: ["cards"],
  Glossary: ["book", "bulb", "cards", "letter"],
};

/** 32-bit FNV-1a. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** The same drawing for a note in both editions: tags and slug are shared, the title is not. */
export function pickArt(note: Pick<Note, "slug" | "section" | "tags">): Art {
  const pinned = PINNED[note.slug];
  if (pinned) return pinned;
  const words = new Set([...note.tags, note.slug, ...note.slug.split("-")]);
  const matches = SUBJECTS.flatMap(([name, subject]) =>
    subject.split(" ").some((word) => words.has(word)) ? [name] : [],
  );
  const names =
    note.section === "Maps" || !matches.length
      ? FALLBACK[note.section]
      : matches;
  return {
    name: names[hash(note.slug) % names.length],
    hue: HUES[hash(`${note.slug}/hue`) % HUES.length],
  };
}
