import { isValidElement, type ReactElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { COVERS } from "@/components/blog/covers";
import { getNotes, type Section } from "@/lib/devlog";
import Image from "./opengraph-image";

const card = vi.hoisted(() => vi.fn());
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown) {
      card(element);
    }
  },
}));

/** The right half of the card for the first note of a section, with or without a cover. */
async function picture(section: Section, covered: boolean) {
  const { slug } = getNotes().find(
    (n) => n.section === section && n.slug in COVERS === covered,
  )!;
  await Image({ params: Promise.resolve({ slug }) });
  const root = card.mock.lastCall![0] as ReactElement<{
    children: ReactNode[];
  }>;
  return root.props.children.filter(isValidElement).at(-1) as ReactElement<{
    src: string;
    style: { background: string };
  }>;
}

it("draws a case's cover in the theme's own colours", async () => {
  const { src } = (await picture("Debug cases", true)).props;
  const svg = Buffer.from(src.split(",")[1], "base64").toString();
  expect(svg).toContain("#e6d8c0");
  expect(svg).not.toMatch(/var\(|undefined/);
});

it("puts a lesson's icon on the lesson tint", async () => {
  const { style } = (await picture("Lessons", false)).props;
  expect(style.background).toBe("#ecdfb9");
});
