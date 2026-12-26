import { useActiveSectionContext } from "../containers/active-section";
import type { SectionName } from "./types";
import { useCallback, useEffect, useState } from "react";

export function useSectionInView(sectionName: string, threshold = 0.75) {
  const [node, setNode] = useState<Element | null>(null);
  const [inView, setInView] = useState(false);
  const ref = useCallback((el: Element | null) => setNode(el), []);
  const { setActiveSection, timeOfLastClick } = useActiveSectionContext();

  useEffect(() => {
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, threshold]);

  useEffect(() => {
    if (inView && Date.now() - timeOfLastClick > 1000) {
      setActiveSection(sectionName);
    }
  }, [inView, setActiveSection, timeOfLastClick, sectionName]);

  return {
    ref,
  };
}

/** Marks the section under a reading line that slides from 20% to 70% of the viewport as the
    page scrolls: a fixed line would miss the first section on a tall screen, or the last. */
export function useActiveSection(ids: string[]) {
  const { setActiveSection, timeOfLastClick } = useActiveSectionContext();

  useEffect(() => {
    const update = () => {
      // A click has already set its target; do not light up what the scroll passes.
      if (Date.now() - timeOfLastClick <= 1000) return;
      const range = document.documentElement.scrollHeight - window.innerHeight;
      const progress = range > 0 ? window.scrollY / range : 0;
      const line = window.innerHeight * (0.2 + 0.5 * progress);
      const current = ids.filter(
        (id) => document.getElementById(id)!.getBoundingClientRect().top <= line,
      );
      setActiveSection(`/#${current.at(-1) ?? ids[0]}` as SectionName);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [ids, setActiveSection, timeOfLastClick]);
}
