import NextLink from "next/link";
import { Globe } from "lucide-react";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";

export function languageAlternates(suffix: string) {
  return { en: blogPath("en", suffix), "zh-Hans": blogPath("zh-Hans", suffix) };
}

export function LanguageLink({
  locale,
  suffix = "",
}: {
  locale: BlogLocale;
  suffix?: string;
}) {
  const target = locale === "en" ? "zh-Hans" : "en";
  return (
    <NextLink href={blogPath(target, suffix)} hrefLang={target} lang={target}>
      <Globe aria-hidden />
      {target === "en" ? "English" : "简体中文"}
    </NextLink>
  );
}
