import {
  BookOpen,
  Bug,
  Check,
  CircleSlash,
  Code,
  Copy,
  Crosshair,
  Database,
  DraftingCompass,
  FileText,
  FolderOpen,
  Lightbulb,
  Link,
  ListChecks,
  ListOrdered,
  Map,
  MessageSquareQuote,
  NotebookText,
  RefreshCw,
  ScrollText,
  SquareTerminal,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { iconId, type NoteIcon } from "@/lib/note-icons";

export const ICONS: Record<NoteIcon, LucideIcon> = {
  book: BookOpen,
  bug: Bug,
  check: Check,
  code: Code,
  compass: DraftingCompass,
  copy: Copy,
  excluded: CircleSlash,
  flow: Workflow,
  folder: FolderOpen,
  lightbulb: Lightbulb,
  link: Link,
  log: ScrollText,
  map: Map,
  notebook: NotebookText,
  quote: MessageSquareQuote,
  repeat: RefreshCw,
  sql: Database,
  steps: ListChecks,
  target: Crosshair,
  terminal: SquareTerminal,
  text: FileText,
  timeline: ListOrdered,
  wrench: Wrench,
};

/** The symbols the rendered note body points at with `<use>`; only those it uses. */
export function NoteIconSprite({ html }: { html: string }) {
  const used = (Object.keys(ICONS) as NoteIcon[]).filter((icon) =>
    html.includes(`"#${iconId(icon)}"`),
  );
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      {used.map((icon) => {
        const Icon = ICONS[icon];
        return (
          <symbol key={icon} id={iconId(icon)} viewBox="0 0 24 24">
            <Icon strokeWidth={1.75} />
          </symbol>
        );
      })}
    </svg>
  );
}
