"use client";

import { useEffect, useRef, useState } from "react";

/** Three lines, with a toggle only where the text is really cut at the current width. */
export default function ProjectDescription({
  title,
  text,
}: {
  title: string;
  text: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const el = ref.current;
    // Open, the text always fits: keep the last answer so that "Show less" stays.
    if (!el || open) return;
    const observer = new ResizeObserver(() =>
      setCut(el.scrollHeight > el.clientHeight),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  const label = open ? "Show less" : "Show more";
  return (
    <div className="mb-1.5">
      <p
        ref={ref}
        className={`text-[13.5px] text-gray-700 dark:text-white/65 leading-[1.55] ${open ? "" : "line-clamp-3 [@media(scripting:none)]:line-clamp-none"}`}
      >
        {text}
      </p>
      {/* Always laid out: appearing after hydration it would push the sections below and
          move a deep link off its target. */}
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${label}: ${title}`}
        onClick={() => setOpen((o) => !o)}
        style={{ visibility: cut ? "visible" : "hidden" }}
        className="mt-1 py-1 text-[12px] font-mono text-sky-700 dark:text-sky-400 hover:underline underline-offset-2"
      >
        {label}
      </button>
    </div>
  );
}
