"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "@/containers/theme-context";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import { LanguageLink } from "./language-link";

/** Links the current page to its twin; nothing on a note the other edition does not have. */
export function EditionLink({
  locale,
  untranslated,
}: {
  locale: BlogLocale;
  untranslated: string[];
}) {
  const suffix = (usePathname() ?? "").slice(blogPath(locale).length);
  if (untranslated.includes(suffix.slice(1))) return null;
  return <LanguageLink locale={locale} suffix={suffix} />;
}

/** The way to the index's search field from every other page. */
export function SearchLink({ locale }: { locale: BlogLocale }) {
  if (usePathname() === blogPath(locale)) return null;
  return (
    <NextLink href={`${blogPath(locale)}?q=`}>
      {locale === "zh-Hans" ? "搜索" : "Search"}
    </NextLink>
  );
}

export function ThemeToggle({ locale }: { locale: BlogLocale }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";
  const label =
    locale === "zh-Hans"
      ? dark
        ? "切换到浅色主题"
        : "切换到深色主题"
      : dark
        ? "Switch to light theme"
        : "Switch to dark theme";
  return (
    <button
      type="button"
      className="blog-theme-toggle"
      onClick={toggleTheme}
      aria-label={label}
    >
      {/* By class, not state: the state says "dark" until the saved theme is read. */}
      <span className="hidden dark:inline">
        {locale === "zh-Hans" ? "浅色" : "Light"}
      </span>
      <span className="dark:hidden">
        {locale === "zh-Hans" ? "深色" : "Dark"}
      </span>
    </button>
  );
}
