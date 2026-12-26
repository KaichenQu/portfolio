import NextLink from "next/link";
import { blogFonts } from "@/components/blog/fonts";
import {
  EditionLink,
  SearchLink,
  ThemeToggle,
} from "@/components/blog/top-bar-controls";
import { getNotes } from "@/lib/devlog";
import { blogPath, type BlogLocale } from "@/lib/blog-locale";
import "./blog-theme.css";

export default function BlogLayout({
  children,
  locale,
}: {
  children: React.ReactNode;
  locale: BlogLocale;
}) {
  const zh = locale === "zh-Hans";
  const twins = new Set(
    getNotes({ locale: zh ? "en" : "zh-Hans" }).map((n) => n.slug),
  );
  const untranslated = getNotes({ locale })
    .filter((n) => !twins.has(n.slug))
    .map((n) => n.slug);
  const home = (
    <NextLink href="/" className="blog-home">
      {zh ? "首页" : "Home"}
    </NextLink>
  );
  const blog = zh ? "博客" : "Blog";

  return (
    <div lang={zh ? locale : undefined} className={`blog-root ${blogFonts}`}>
      <a href="#index-notes" className="blog-index-skip">
        {zh ? "跳到笔记" : "Skip to notes"}
      </a>
      <header className="blog-top">
        <div className="blog-wrap">
          <NextLink href="/" className="blog-name">
            Kelson Qu
          </NextLink>
          <nav aria-label={zh ? "站点导航" : "Site"} className="blog-site-nav">
            {home}
            <NextLink href={blogPath(locale)} aria-current="true">
              {blog}
            </NextLink>
            <SearchLink locale={locale} />
            <EditionLink locale={locale} untranslated={untranslated} />
            <ThemeToggle locale={locale} />
          </nav>
        </div>
      </header>
      {children}
      <footer className="blog-foot">
        <div className="blog-wrap">
          <span>Kelson Qu</span>
          <div>
            {home}
            <NextLink href={blogPath(locale)}>{blog}</NextLink>
            <EditionLink locale={locale} untranslated={untranslated} />
          </div>
        </div>
      </footer>
    </div>
  );
}
