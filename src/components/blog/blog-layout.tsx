import NextLink from "next/link";
import Explorer from "@/components/blog/explorer";
import { blogFonts } from "@/components/blog/fonts";
import { EditionLink, ThemeToggle } from "@/components/blog/top-bar-controls";
import { getNotes, SECTIONS } from "@/lib/devlog";
import { searchDocs } from "@/lib/blog-search";
import { blogPath, sectionLabel, type BlogLocale } from "@/lib/blog-locale";
import "./blog-theme.css";

export default function BlogLayout({
  children,
  locale,
}: {
  children: React.ReactNode;
  locale: BlogLocale;
}) {
  const zh = locale === "zh-Hans";
  const notes = getNotes({ locale });
  const others = getNotes({ locale: zh ? "en" : "zh-Hans" });
  const twins = new Set(others.map((n) => n.slug));
  const untranslated = notes
    .filter((n) => !twins.has(n.slug))
    .map((n) => n.slug);
  const docs = new Map(searchDocs(notes, others).map((d) => [d.slug, d]));
  const groups = SECTIONS.map(([, section]) => ({
    section: sectionLabel(section, locale),
    notes: notes
      .filter((n) => n.section === section)
      .map(({ slug }) => docs.get(slug)!),
  })).filter((g) => g.notes.length > 0);
  const home = (
    <NextLink href="/" className="blog-home">
      {zh ? "首页" : "Home"}
    </NextLink>
  );
  const blog = zh ? "博客" : "Blog";

  return (
    <div lang={zh ? locale : undefined} className={`blog-root ${blogFonts}`}>
      <a href="#index-cases-title" className="blog-index-skip">
        {zh ? "跳到案例" : "Skip to cases"}
      </a>
      <header className="blog-top">
        <div className="blog-wrap">
          <NextLink href="/" className="blog-name">
            Kelson Qu
          </NextLink>
          <div className="blog-top-links">
            <nav
              aria-label={zh ? "站点导航" : "Site"}
              className="blog-site-nav"
            >
              {home}
              <NextLink href={blogPath(locale)} aria-current="true">
                {blog}
              </NextLink>
              <EditionLink locale={locale} untranslated={untranslated} />
            </nav>
            {groups.length > 0 && <Explorer groups={groups} locale={locale} />}
            <ThemeToggle locale={locale} />
          </div>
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
