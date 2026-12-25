import {
  Activity,
  BookOpen,
  Boxes,
  Bug,
  CircleSlash,
  ClipboardCheck,
  Code,
  Cog,
  CornerUpLeft,
  Crosshair,
  DraftingCompass,
  FolderOpen,
  Hash,
  Landmark,
  Lightbulb,
  Link,
  ListChecks,
  ListOrdered,
  Map,
  MessageSquareQuote,
  NotebookText,
  RefreshCw,
  Scale,
  Signpost,
  Split,
  SquareTerminal,
  TriangleAlert,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { iconId, type NoteIcon } from "@/lib/note-icons";

export const ICONS: Record<NoteIcon, LucideIcon> = {
  alert: TriangleAlert,
  back: CornerUpLeft,
  background: Landmark,
  book: BookOpen,
  bug: Bug,
  code: Code,
  compass: DraftingCompass,
  decision: Scale,
  excluded: CircleSlash,
  flow: Workflow,
  folder: FolderOpen,
  lightbulb: Lightbulb,
  link: Link,
  map: Map,
  mechanism: Cog,
  modules: Boxes,
  notebook: NotebookText,
  options: Split,
  pulse: Activity,
  quote: MessageSquareQuote,
  repeat: RefreshCw,
  section: Hash,
  signpost: Signpost,
  steps: ListChecks,
  target: Crosshair,
  terminal: SquareTerminal,
  timeline: ListOrdered,
  verify: ClipboardCheck,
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
