import type { CSSProperties } from "react";
import { pickArt, type Art } from "@/lib/blog-art";
import type { Note } from "@/lib/devlog";
import { ART, type ArtName } from "./art";
import "./art/art.css";

const PIXELS = { tile: 96, card: 132, feature: 344 };

type Size = { size: keyof typeof PIXELS; className?: string };

/**
 * Points at the drawing's file instead of inlining its paths, so a page listing every note stays
 * small. CSS variables reach into the referenced file, so it still follows the theme; an ancestor
 * can recolour the block behind the subject by setting --art-patch.
 */
export function Drawing({
  name,
  hue = "blue",
  size,
  className,
}: { name: ArtName; hue?: Art["hue"] } & Size) {
  return (
    <svg
      viewBox="0 0 1000 1000"
      width={PIXELS[size]}
      height={PIXELS[size]}
      aria-hidden="true"
      focusable="false"
      data-art={name}
      className={className}
      style={{ "--art-hue": `var(--blog-art-${hue})` } as CSSProperties}
    >
      <use href={`${ART[name].src}#art`} />
    </svg>
  );
}

export function PostArt({
  note,
  ...rest
}: {
  note: Pick<Note, "slug" | "section" | "type" | "tags" | "title">;
} & Size) {
  return <Drawing {...pickArt(note)} {...rest} />;
}
