"use client";

import { useEffect, useState } from "react";
import { motion, useScroll, useSpring } from "framer-motion";
import Image from "next/image";
import {
  Mail,
  ArrowUpRight,
  MapPin,
  Linkedin,
  ExternalLink,
  FileText,
} from "lucide-react";

import { GitHubBrandIcon } from "@/components/icons/GitHubBrandIcon";
import Contact from "@/components/contact";
import ProjectDescription from "@/components/project-description";
import ResumeDialog from "@/components/resume-dialog";
import SidebarNav from "@/components/sidebar-nav";
import SkillMap from "@/components/skillmap";
import { Clock } from "@/components/timer";
import { projectsData } from "@/lib/data";
import { useActiveSection } from "@/lib/useInView";
import { useActiveSectionContext } from "@/containers/active-section";

// ── Data ─────────────────────────────────────────────────────────────────────

const EXPERIENCE = [
  {
    period: "Jan 2025 — Present",
    role: "Research Assistant",
    company: "Northeastern MIG Lab",
    href: "https://www.northeastern.edu/",
    location: "San Jose, CA",
    description:
      "Built HuskySQL, a natural-language Text-to-SQL system on the BIRD benchmark with a divide-and-conquer chain-of-thought LLM pipeline, raising accuracy from 48% to 57%. Engineered a PyTorch training and evaluation pipeline for 7 MRI segmentation models.",
    tags: ["Python", "LLM", "Text-to-SQL", "PyTorch"],
  },
  {
    period: "Jul — Dec 2025",
    role: "Backend Engineer Intern",
    company: "Evenness Inc.",
    href: "https://www.evenness.rocks/",
    location: "Cupertino, CA",
    description:
      "Built an LLM-assisted WCAG 2.2 compliance scanner in Python and FastAPI, multi-tenant auth in TypeScript and Express, and CI/CD with OpenTelemetry tracing on GCP.",
    tags: ["Python", "FastAPI", "TypeScript", "LLM", "GCP"],
  },
  {
    period: "Jul 2022 — May 2023",
    role: "R&D Engineer Intern",
    company: "BMW Group",
    href: "https://www.bmwgroup.com/",
    location: "Shanghai, China",
    description:
      "Contributed to R&D initiatives at BMW Group, working on data engineering and internal tooling for automotive R&D workflows.",
    tags: ["Python", "Data Engineering", "ETL"],
  },
  {
    period: "Jul — Oct 2021",
    role: "R&D Engineer Intern",
    company: "CDP Group",
    href: "https://www.cdpgroupltd.com/",
    location: "Shanghai, China",
    description:
      "Early-career R&D work, gaining foundational engineering experience across the stack.",
    tags: ["Software Engineering"],
  },
];

const EDUCATION = [
  {
    period: "Sep 2023 — Aug 2026",
    degree: "M.S. · Computer Science",
    school: "Northeastern University",
    href: "https://www.northeastern.edu/",
    note: "GPA 3.9 / 4.0 · San Jose, CA",
  },
  {
    period: "Sep 2019 — Aug 2023",
    degree: "B.E. · Energy & Power Engineering",
    school: "East China Univ. of Science & Technology",
    href: "https://www.ecust.edu.cn/en/",
    note: "GPA 3.6 / 4.0 · Shanghai, China",
  },
];

// ── Cursor glow (dark mode only) ─────────────────────────────────────────────

function CursorGlow() {
  useEffect(() => {
    const handle = (e: MouseEvent) => {
      document.documentElement.style.setProperty("--mx", `${e.clientX}px`);
      document.documentElement.style.setProperty("--my", `${e.clientY}px`);
    };
    window.addEventListener("mousemove", handle);
    return () => window.removeEventListener("mousemove", handle);
  }, []);
  return (
    <div
      className="pointer-events-none fixed inset-0 z-30 hidden dark:block"
      style={{
        background:
          "radial-gradient(600px at var(--mx, 50%) var(--my, 50%), rgba(56, 189, 248, 0.08), transparent 80%)",
      }}
    />
  );
}

// ── Scroll progress bar ──────────────────────────────────────────────────────

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  });
  return (
    <motion.div
      className="fixed top-0 left-0 right-0 h-[2px] origin-left z-[9999] bg-gradient-to-r from-pink-400 via-sky-500 to-blue-400 pointer-events-none"
      style={{ scaleX }}
    />
  );
}

// ── Sidebar ──────────────────────────────────────────────────────────────────

function Sidebar({ resumeUrl }: { resumeUrl: string }) {
  const { activeSection } = useActiveSectionContext();
  return (
    <header className="lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-between lg:py-14 pt-24 pb-12">
      <div className="flex flex-col items-center text-center">
        {/* Avatar — centered above the name */}
        <div className="rise relative w-24 h-24 mb-5">
          <div className="relative w-24 h-24 rounded-full overflow-hidden ring-2 ring-sky-400/50 ring-offset-4 ring-offset-gray-50 dark:ring-offset-gray-900 bg-white dark:bg-gray-800 shadow-lg shadow-sky-500/10">
            <Image
              src="/boy.png"
              alt="Kelson Qu"
              fill
              sizes="96px"
              priority
              className="object-cover object-center scale-110"
            />
          </div>
          {/* online indicator */}
          <span className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-white dark:bg-gray-900 ring-2 ring-gray-50 dark:ring-gray-900">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute h-full w-full rounded-full bg-green-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-green-500" />
            </span>
          </span>
        </div>

        {/* Name */}
        <h1
          className="rise text-[2.5rem] lg:text-[2.75rem] font-bold tracking-[-0.02em] text-gray-900 dark:text-white leading-[1.02]"
          style={{ animationDelay: "0.05s" }}
        >
          Kelson Qu
        </h1>

        {/* Role */}
        <p
          className="rise mt-2 text-[13px] font-mono uppercase tracking-[0.18em] text-sky-700 dark:text-sky-400"
          style={{ animationDelay: "0.12s" }}
        >
          Full-Stack &amp; AI Engineer
        </p>

        {/* Tagline */}
        <p
          className="rise mt-4 text-[13.5px] text-gray-600 dark:text-white/65 max-w-[18rem] leading-[1.55]"
          style={{ animationDelay: "0.18s" }}
        >
          Building full-stack apps and AI agent systems. M.S. CS @ Northeastern.
        </p>

        {/* Status badge */}
        <div
          className="rise mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/20"
          style={{ animationDelay: "0.24s" }}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
          <span className="text-[12px] font-mono uppercase tracking-wider text-green-700 dark:text-green-400">
            Open to opportunities
          </span>
        </div>

        <div className="self-stretch">
          <SidebarNav active={activeSection} />
        </div>
      </div>

      <div className="mt-10 lg:mt-0 flex flex-col items-center gap-6">
        {/* Social links */}
        <ul className="flex items-center justify-center gap-5 text-gray-600 dark:text-white/60">
          <li>
            <a
              href="https://github.com/KaichenQu"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub"
              className="inline-block hover:text-gray-900 dark:hover:text-white hover:-translate-y-0.5 transition-all"
            >
              <GitHubBrandIcon className="h-5 w-5" />
            </a>
          </li>
          <li>
            <a
              href="https://www.linkedin.com/in/kelsonqu/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="LinkedIn"
              className="inline-block hover:text-gray-900 dark:hover:text-white hover:-translate-y-0.5 transition-all"
            >
              <Linkedin className="h-5 w-5" />
            </a>
          </li>
          <li>
            <a
              href="mailto:kelsonqu@gmail.com"
              aria-label="Email"
              className="inline-block hover:text-gray-900 dark:hover:text-white hover:-translate-y-0.5 transition-all"
            >
              <Mail className="h-5 w-5" />
            </a>
          </li>
          <li>
            <a
              href={resumeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Resume"
              className="inline-block hover:text-gray-900 dark:hover:text-white hover:-translate-y-0.5 transition-all"
            >
              <FileText className="h-5 w-5" />
            </a>
          </li>
        </ul>

        {/* Footer */}
        <div className="w-full text-center text-[11px] text-gray-600 dark:text-white/60 leading-relaxed space-y-1.5">
          <div>
            &copy; {new Date().getFullYear()} Kelson Qu. Built with{" "}
            <a
              href="https://nextjs.org"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-gray-700 dark:hover:text-white/80 underline-offset-2 hover:underline transition-colors"
            >
              Next.js
            </a>{" "}
            &amp;{" "}
            <a
              href="https://tailwindcss.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-gray-700 dark:hover:text-white/80 underline-offset-2 hover:underline transition-colors"
            >
              Tailwind
            </a>
            .
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3 w-3 text-sky-500/70" />
              <span className="uppercase tracking-[0.18em]">Bay Area</span>
              <Clock timeZone="America/Los_Angeles" />
            </span>
            <span className="text-gray-300 dark:text-white/20">·</span>
            <span
              className="inline-flex items-center gap-1.5"
              title="Your local time"
            >
              <span className="uppercase tracking-[0.18em]">You</span>
              <Clock />
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

// ── Section wrapper ──────────────────────────────────────────────────────────

function Section({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-16 mb-16 md:mb-20">
      <div className="sticky top-0 z-20 -mx-6 mb-5 w-screen bg-gray-50/90 dark:bg-gray-900/80 backdrop-blur-md py-3 px-6 lg:hidden border-b border-gray-200/50 dark:border-white/5">
        <h2 className="text-[12px] font-mono font-bold uppercase tracking-[0.22em] text-gray-900 dark:text-white">
          {label}
        </h2>
      </div>
      <h2 className="hidden lg:block text-[12px] font-mono font-bold uppercase tracking-[0.22em] text-gray-600 dark:text-white/60 mb-6">
        {label}
      </h2>
      {children}
    </section>
  );
}

// ── About ────────────────────────────────────────────────────────────────────

function AboutSection({ resumeUrl }: { resumeUrl: string }) {
  const focuses = [
    "Full-Stack Engineering",
    "AI Agents",
    "Distributed Systems",
    "Cloud DEV",
  ];
  const [resumeOpen, setResumeOpen] = useState(false);

  return (
    <Section id="about" label="About">
      <p className="rise text-[19px] md:text-[21px] text-gray-700 dark:text-white/75 leading-[1.55] font-medium tracking-tight max-w-[38rem]">
        I build{" "}
        <span className="relative inline-block text-gray-900 dark:text-white font-semibold">
          full-stack apps
          <span
            aria-hidden
            className="draw absolute left-0 right-0 bottom-0 h-[2px] bg-sky-500/70 dark:bg-sky-400/70 origin-left"
            style={{ animationDelay: "0.35s" }}
          />
        </span>{" "}
        and{" "}
        <span className="relative inline-block text-gray-900 dark:text-white font-semibold">
          AI agent systems
          <span
            aria-hidden
            className="draw absolute left-0 right-0 bottom-0 h-[2px] bg-sky-500/70 dark:bg-sky-400/70 origin-left"
            style={{ animationDelay: "0.55s" }}
          />
        </span>{" "}
        shipped to production.
      </p>
      <ul className="mt-7 flex flex-wrap gap-1.5 sm:gap-2">
        {focuses.map((f, i) => (
          <li
            key={f}
            className="rise whitespace-nowrap text-[10px] sm:text-[11.5px] md:text-[12.5px] font-mono px-2 sm:px-2.5 md:px-3 py-1.5 rounded-full bg-white dark:bg-white/[0.04] border border-gray-200 dark:border-white/10 text-gray-700 dark:text-white/70 hover:border-sky-400/60 hover:text-gray-900 dark:hover:text-white hover:shadow-[0_0_0_3px_rgba(56,189,248,0.08)] hover:-translate-y-0.5 transition-all cursor-default"
            style={{ animationDelay: `${0.3 + i * 0.07}s` }}
          >
            {f}
          </li>
        ))}
      </ul>

      <div
        className="rise mt-8 inline-flex items-center gap-3"
        style={{ animationDelay: "0.2s" }}
      >
        <div className="inline-flex items-center gap-2.5 text-[18px] sm:text-[22px] font-mono font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-sky-400">
          <FileText className="h-6 w-6" />
          Resume
        </div>
        <button
          type="button"
          onClick={() => setResumeOpen(true)}
          className="group relative inline-flex items-center gap-1.5 text-[12.5px] font-mono uppercase tracking-wider px-3 py-1.5 rounded-md text-gray-700 dark:text-white/70 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          View
          <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </button>
        <a
          href={resumeUrl}
          download
          className="group relative inline-flex items-center text-[12.5px] font-mono uppercase tracking-wider text-gray-700 dark:text-white/70 hover:text-sky-700 dark:hover:text-sky-400 transition-colors"
        >
          <span className="relative">
            Download
            <span
              aria-hidden
              className="absolute left-0 -bottom-0.5 h-px w-full bg-current origin-left scale-x-100 transition-transform duration-300 group-hover:scale-x-0"
            />
            <span
              aria-hidden
              className="absolute left-0 -bottom-0.5 h-px w-full bg-sky-500 dark:bg-sky-400 origin-right scale-x-0 transition-transform duration-300 group-hover:origin-left group-hover:scale-x-100"
            />
          </span>
        </a>
      </div>

      {resumeOpen && (
        <ResumeDialog
          pdfHref={resumeUrl}
          onClose={() => setResumeOpen(false)}
        />
      )}
    </Section>
  );
}

// ── Experience ───────────────────────────────────────────────────────────────

function ExperienceSection() {
  return (
    <Section id="experience" label="Experience">
      <ol className="space-y-10 sm:space-y-1">
        {EXPERIENCE.map((entry) => (
          <li
            key={entry.company}
            className="rise-in-view relative grid sm:grid-cols-[130px_1fr] gap-y-3 sm:gap-x-6 sm:p-5 sm:-mx-5 rounded-xl transition-all sm:hover:bg-sky-500/[0.05] sm:hover:shadow-[inset_0_1px_0_0_rgba(148,163,184,0.1)]"
          >
            <div className="text-[11.5px] font-mono font-semibold uppercase tracking-[0.1em] text-gray-600 dark:text-white/60 sm:pt-1.5 leading-relaxed">
              {entry.period}
            </div>

            <div>
              <h3>
                <a
                  href={entry.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[17px] font-semibold tracking-tight text-gray-900 dark:text-white group/link hover:text-sky-700 dark:hover:text-sky-400 transition-colors"
                >
                  {entry.role}{" "}
                  <span className="text-gray-400 dark:text-white/40 mx-1">
                    ·
                  </span>{" "}
                  {/* The arrow never wraps away from the last word. */}
                  {entry.company.slice(0, entry.company.lastIndexOf(" ") + 1)}
                  <span className="whitespace-nowrap">
                    {entry.company.slice(entry.company.lastIndexOf(" ") + 1)}
                    <ArrowUpRight className="inline align-baseline ml-1.5 h-3.5 w-3.5 -translate-y-px opacity-50 group-hover/link:opacity-100 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-1 transition-all" />
                  </span>
                </a>
              </h3>
              <p className="text-[12px] text-gray-600 dark:text-white/60 mt-1 font-mono">
                {entry.location}
              </p>
              <p className="mt-3 text-[15px] text-gray-700 dark:text-white/70 leading-[1.6]">
                {entry.description}
              </p>
              <ul className="mt-3.5 flex flex-wrap gap-1.5">
                {entry.tags.map((tag) => (
                  <li
                    key={tag}
                    className="text-[11.5px] font-mono px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-500/20"
                  >
                    {tag}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>

      {/* Education */}
      <div className="mt-12 pt-10 border-t border-gray-100 dark:border-white/[0.06]">
        <h3 className="text-[12px] font-mono font-bold uppercase tracking-[0.22em] text-gray-600 dark:text-white/60 mb-5">
          Education
        </h3>
        <ol className="space-y-5">
          {EDUCATION.map((edu) => (
            <li
              key={edu.school}
              className="grid sm:grid-cols-[130px_1fr] gap-y-1 sm:gap-x-6 sm:p-3 sm:-mx-3 rounded-lg transition-colors hover:bg-gray-100/60 dark:hover:bg-white/[0.03]"
            >
              <div className="text-[11.5px] font-mono font-semibold uppercase tracking-[0.1em] text-gray-600 dark:text-white/60 sm:pt-1 leading-relaxed">
                {edu.period}
              </div>
              <div>
                <a
                  href={edu.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white hover:text-sky-700 dark:hover:text-sky-400 transition-colors"
                >
                  {edu.school}
                </a>
                <p className="text-[14px] text-gray-700 dark:text-white/70 mt-1">
                  {edu.degree}
                </p>
                <p className="text-[12px] text-gray-600 dark:text-white/60 mt-0.5 font-mono">
                  {edu.note}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}

// ── Projects ─────────────────────────────────────────────────────────────────

function ProjectsSection() {
  return (
    <Section id="projects" label="Projects">
      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {projectsData.map((p) => {
          const primaryUrl = p.demoUrl || p.githubUrl || p.link || "";
          // A card without a link must not react to the pointer as if it had one.
          const zoom = primaryUrl
            ? "transition-transform duration-500 group-hover/card:scale-[1.04]"
            : "";
          return (
            <li
              key={p.title}
              className={`rise-in-view group/card relative flex flex-col rounded-2xl border border-gray-200/70 dark:border-white/[0.08] bg-white/50 dark:bg-white/[0.02] overflow-hidden transition-all duration-300 ${primaryUrl ? "hover:border-sky-300/60 dark:hover:border-sky-500/30 hover:bg-white dark:hover:bg-white/[0.04] hover:shadow-lg hover:shadow-sky-500/5" : ""}`}
            >
              {/* Image */}
              <div className="relative w-full aspect-[16/10] overflow-hidden bg-gray-100 dark:bg-white/[0.04]">
                {/* Themed heroes ship a light and a dark render; swap them in CSS so SSR never flashes the wrong one. */}
                <Image
                  src={p.imageUrl}
                  alt={p.title}
                  fill
                  sizes="(max-width: 640px) 100vw, 50vw"
                  className={`object-cover ${zoom} ${p.imageUrlDark ? "dark:hidden" : ""}`}
                />
                {p.imageUrlDark && (
                  <Image
                    src={p.imageUrlDark}
                    alt={p.title}
                    fill
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className={`object-cover ${zoom} hidden dark:block`}
                  />
                )}
                {primaryUrl && (
                  <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent opacity-0 group-hover/card:opacity-100 transition-opacity duration-300" />
                )}
                {(p.githubUrl || p.demoUrl) && (
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover/card:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-300">
                    {p.githubUrl && (
                      <a
                        href={p.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Source code: ${p.title}`}
                        className="p-1.5 rounded-lg bg-black/60 backdrop-blur-sm text-white/90 hover:text-white hover:bg-black/80 transition-all"
                      >
                        <GitHubBrandIcon className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {p.demoUrl && (
                      <a
                        href={p.demoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Live demo: ${p.title}`}
                        className="p-1.5 rounded-lg bg-black/60 backdrop-blur-sm text-white/90 hover:text-white hover:bg-black/80 transition-all"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="flex flex-col flex-1 p-4">
                <h3 className="mb-2">
                  {primaryUrl ? (
                    <a
                      href={primaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-baseline gap-1 text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white group/link hover:text-sky-700 dark:hover:text-sky-400 transition-colors leading-snug"
                    >
                      <span>{p.title}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 -translate-y-px opacity-50 group-hover/link:opacity-100 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5 transition-all flex-shrink-0" />
                    </a>
                  ) : (
                    <span className="text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white leading-snug">
                      {p.title}
                    </span>
                  )}
                </h3>
                <ProjectDescription title={p.title} text={p.description} />
                <ul className="mt-auto flex flex-wrap gap-1.5">
                  {p.tags.slice(0, 4).map((tag) => (
                    <li
                      key={tag}
                      className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-500/20"
                    >
                      {tag}
                    </li>
                  ))}
                  {p.tags.length > 4 && (
                    <li className="text-[11px] font-mono px-2 py-0.5 rounded-md text-gray-600 dark:text-white/65">
                      +{p.tags.length - 4}
                    </li>
                  )}
                </ul>
              </div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

// ── Skills ───────────────────────────────────────────────────────────────────

function SkillsSection() {
  return (
    <Section id="skills" label="Skills">
      <SkillMap />
    </Section>
  );
}

// ── Contact ──────────────────────────────────────────────────────────────────

function ContactSection({ resumeUrl }: { resumeUrl: string }) {
  return (
    <Section id="contact" label="Contact">
      <Contact resumeUrl={resumeUrl} />
    </Section>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

// Until /api/resume answers, so that its links neither appear late nor move the page.
const DEFAULT_RESUME = "/resume/KaichenQu-Resume.pdf";

const SECTIONS = ["about", "projects", "experience", "skills", "contact"];

export default function Home() {
  const [resumeUrl, setResumeUrl] = useState(DEFAULT_RESUME);
  useActiveSection(SECTIONS);

  useEffect(() => {
    fetch("/api/resume")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.filename) setResumeUrl(`/resume/${d.filename}`);
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <ScrollProgress />
      <CursorGlow />
      {/* lg:px-20 keeps the right column clear of the fixed theme toggle
          (right-5 + 48px button) on 1024–1340px viewports. */}
      <div className="mx-auto min-h-screen max-w-screen-xl px-6 lg:flex lg:gap-x-12 lg:px-20">
        <div className="lg:w-2/5 xl:w-[38%]">
          <Sidebar resumeUrl={resumeUrl} />
        </div>
        <main className="lg:w-3/5 xl:w-[62%] lg:py-24 pt-8 pb-16">
          <AboutSection resumeUrl={resumeUrl} />
          <ProjectsSection />
          <ExperienceSection />
          <SkillsSection />
          <ContactSection resumeUrl={resumeUrl} />
        </main>
      </div>
    </>
  );
}
