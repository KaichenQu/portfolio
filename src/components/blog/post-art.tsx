import clsx from "clsx";
import { ART_KIND, noteIcon } from "@/lib/blog-art";
import type { Note } from "@/lib/devlog";
import CoverArt from "./cover-art";
import { COVERS } from "./covers";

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
}: {
  note: Note;
  className: string;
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
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        focusable="false"
      >
        {/* Without a size the cover takes the frame's size instead of the view box's. */}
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
