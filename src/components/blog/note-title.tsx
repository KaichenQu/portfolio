import { Fragment, type ReactNode } from "react";
import type { BlogLocale } from "@/lib/blog-locale";
import { mosaic } from "./mosaic";

const PARTICLE = /^[的了与和或个时后]$/;
/** A number, the space after it, and the unit or measure word that belongs to it. */
const UNIT =
  /(?<![\w.-])(\d[\d.]*) (?=[a-zA-Z%]{1,3}(?![\w-])|\p{Script=Han})/gu;
const words = new Intl.Segmenter("zh-Hans", { granularity: "word" });

/**
 * A Chinese title cut where a line may break. The dictionary splits words it does not know into
 * single characters, so one of those stays with its neighbours; a particle or a measure word ends a
 * phrase and never starts one. Eight characters fill a line of a phone's heading beside its icon,
 * so a phrase ends before the known word that would take it past six; single characters may follow.
 */
export function phrases(title: string): string[] {
  const out: string[] = [];
  let last = "";
  for (const { segment, isWordLike } of words.segment(
    title.replace(UNIT, "$1\u00a0"),
  )) {
    const run = /\p{Script=Han}*$/u.exec(out.at(-1) ?? "")![0].length;
    const starts = PARTICLE.test(last)
      ? isWordLike && !PARTICLE.test(segment)
      : segment.length > 1 &&
        (last.length > 1 || (run > 0 && run + segment.length > 6));
    if (starts) out.push(segment);
    else out.push((out.pop() ?? "") + segment);
    last = segment;
  }
  return out;
}

/** A title for a heading or a row. CSS `word-break: auto-phrase` covers Japanese only. */
export function noteTitle(title: string, locale: BlogLocale = "en"): ReactNode {
  if (locale === "en") return mosaic(title, locale);
  return (
    <span className="blog-phrases">
      {phrases(title).map((phrase, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {mosaic(phrase, locale)}
        </Fragment>
      ))}
    </span>
  );
}
