"use client";

import clsx from "clsx";
import { useActiveSectionContext } from "@/containers/active-section";
import { links } from "@/lib/data";

/** The site nav list of the home sidebar; `active` is the hash of the current item. */
export default function SidebarNav({ active }: { active: string }) {
  const { setActiveSection, setTimeOfLastClick } = useActiveSectionContext();

  return (
    <nav className="hidden lg:block mt-8" aria-label="In-page jump links">
      <ul className="flex flex-col items-start gap-px">
        {links.map((link) => {
          const isSection = link.hash.startsWith("/#");
          const isActive = link.hash === active;
          return (
            <li key={link.hash}>
              <a
                href={isSection ? link.hash.slice(1) : link.hash}
                aria-current={isActive || undefined}
                onClick={() => {
                  if (!isSection) return;
                  setActiveSection(link.hash);
                  setTimeOfLastClick(Date.now());
                }}
                className="group inline-flex items-center py-1.5"
              >
                <span
                  className={clsx(
                    "h-px transition-all duration-300 mr-3",
                    isActive
                      ? "w-12 bg-gray-900 dark:bg-white"
                      : "w-6 bg-gray-300 dark:bg-white/30 group-hover:w-9 group-hover:bg-gray-700 dark:group-hover:bg-white/70",
                  )}
                />
                <span
                  className={clsx(
                    "text-[13px] font-mono uppercase tracking-[0.2em] transition-colors duration-300",
                    isActive
                      ? "text-gray-900 dark:text-white font-semibold"
                      : "text-gray-600 dark:text-white/55 group-hover:text-gray-800 dark:group-hover:text-white/85",
                  )}
                >
                  {link.nameEng}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
