import clsx from "clsx";
import { ART_KIND, noteIcon } from "@/lib/blog-art";
import type { Note } from "@/lib/devlog";
import CoverArt from "./cover-art";
import { COVERS, FOCUS } from "./covers";

/** Whether the note has a picture; a note without one is known by its icon. */
export const hasCover = (note: Pick<Note, "slug" | "cover">) =>
  note.slug in COVERS || note.cover?.kind === "art";

/**
 * The note's cover, else its icon on a flat tile. The class gives the frame its size and the
 * cover is cropped to fill it.
 *
 * A drawn cover is referenced, not inlined, so a page listing every case stays small. Custom
 * properties reach into the referenced file, so it still follows the kind and the theme.
 */
export function PostArt({
  note,
  className,
  banner = false,
}: {
  note: Note;
  className: string;
  /** Cut to 2:1 around the cover's own focus. */
  banner?: boolean;
}) {
  const frame = {
    className: clsx("note-art", className),
    "data-kind": ART_KIND[note.section],
  };
  const cover = COVERS[note.slug];
  if (cover)
    return (
      <svg
        {...frame}
        viewBox={
          banner
            ? `0 ${(FOCUS[note.slug] ?? 400) - 300} 1200 600`
            : "0 0 1200 800"
        }
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        focusable="false"
      >
        {/* Without a size the cover shrinks to the banner's 600 units. */}
        <use href={`${cover.src}#cover`} width="1200" height="800" />
      </svg>
    );
  if (note.cover?.kind === "art")
    return <CoverArt note={note} decorative className={frame.className} />;
  const Icon = noteIcon(note);
  return (
    <span {...frame}>
      <Icon aria-hidden />
    </span>
  );
}

/** The note's icon on its kind's tint, at the start of a row. */
export function NoteTile({ note }: { note: Note }) {
  const Icon = noteIcon(note);
  return (
    <span className="note-tile" data-kind={ART_KIND[note.section]}>
      <Icon aria-hidden />
    </span>
  );
}
