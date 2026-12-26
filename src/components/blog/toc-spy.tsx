"use client";

import { useEffect, useState } from "react";

/** Marks the heading being read with `aria-current` and shows how far down the page is. */
export default function TocSpy() {
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>(".note-toc a"),
    );
    const headings = links.map((a) =>
      document.getElementById(decodeURIComponent(a.hash.slice(1))),
    );
    const update = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      setPercent(
        room > 0 ? Math.min(100, Math.round((window.scrollY / room) * 100)) : 100,
      );
      const atEnd =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 2;
      const below = headings.findIndex(
        (h) => h && h.getBoundingClientRect().top > window.innerHeight * 0.25,
      );
      const current =
        atEnd || below === -1 ? links.length - 1 : Math.max(0, below - 1);
      links.forEach((a, i) => {
        if (i === current) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return <span className="note-pct">{percent}%</span>;
}
