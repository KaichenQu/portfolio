import { existsSync } from "node:fs";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import Contact from "@/components/contact";
import ProjectDescription from "@/components/project-description";
import SkillMap from "@/components/skillmap";
import ActiveSectionContextProvider from "@/containers/active-section";
import ResumeDialog from "@/components/resume-dialog";
import { projectsData } from "@/lib/data";
import Home from "./page";

const fetchMock = vi.fn();
let observed: Element[];

beforeEach(() => {
  observed = [];
  fetchMock
    .mockReset()
    .mockImplementation(async () => Response.json({ filename: "cv.pdf" }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe(el: Element) {
        observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    },
  );

  // jsdom has no modal dialogs: the parts of the HTML spec this page relies on.
  let opener: HTMLElement | null = null;
  const onEscape = ({ key }: KeyboardEvent) => {
    if (key === "Escape")
      document.querySelector<HTMLDialogElement>("dialog[open]")?.close();
  };
  HTMLDialogElement.prototype.showModal = function () {
    if (this.open) throw new DOMException("already open", "InvalidStateError");
    opener = document.activeElement as HTMLElement;
    this.open = true;
    this.querySelector<HTMLElement>("button, a[href]")?.focus();
    document.addEventListener("keydown", onEscape);
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    opener?.focus();
    document.removeEventListener("keydown", onEscape);
    this.dispatchEvent(new Event("close"));
  };
});

async function renderHome() {
  render(
    <ActiveSectionContextProvider>
      <Home />
    </ActiveSectionContextProvider>,
  );
  await screen.findByRole(
    "textbox",
    { name: "Your message" },
    { timeout: 5000 },
  );
  await waitFor(() =>
    expect(screen.getByRole("link", { name: /View My Resume/ })).toHaveAttribute(
      "href",
      "/resume/cv.pdf",
    ),
  );
}

describe("Home", () => {
  it("asks for the resume once and leaves no observer on #contact", async () => {
    await renderHome();

    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/resume"),
    ).toHaveLength(1);
    // The active section comes from the scroll position alone.
    const contact = document.getElementById("contact")!;
    expect(observed.filter((el) => contact.contains(el))).toEqual([]);
  });

  it("names each project card link after its project and shows it on focus", async () => {
    await renderHome();

    for (const p of projectsData) {
      for (const [label, url] of [
        ["Source code", p.githubUrl],
        ["Live demo", p.demoUrl],
      ]) {
        if (!url) continue;
        const link = screen.getByRole("link", { name: `${label}: ${p.title}` });
        expect(link.parentElement).toHaveClass(
          "opacity-0",
          "focus-within:opacity-100",
        );
      }
    }
  });

  it.each(["Escape", "Close", "backdrop"])(
    "moves focus into the resume dialog and back to its button (%s)",
    async (way) => {
      await renderHome();
      const view = screen.getByRole("button", { name: "View" });
      view.focus();
      fireEvent.click(view);

      const dialog = screen.getByRole("dialog", { name: "Resume preview" });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
      expect(document.body.style.overflow).toBe("hidden");

      if (way === "Escape")
        fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      else if (way === "Close")
        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      else fireEvent.click(dialog);

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(view).toHaveFocus();
      expect(document.body.style.overflow).toBe("");
    },
  );

  it("opens the resume dialog once when StrictMode repeats the effect", () => {
    render(
      <StrictMode>
        <ResumeDialog pdfHref="/cv.pdf" onClose={() => {}} />
      </StrictMode>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("open");
  });

  it("keeps each experience arrow on the line of the last word", async () => {
    await renderHome();
    const last = screen.getByText("Inc.");
    expect(last).toHaveClass("whitespace-nowrap");
    expect(last.querySelector("svg")).toBeInTheDocument();
    expect(last.closest("a")).toHaveTextContent("Backend Engineer Intern · Evenness Inc.");
  });

  it("gives the zoomed resume a scroll area of its zoomed size", async () => {
    await renderHome();
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    const zoomIn = screen.getByRole("button", { name: "Zoom in" });
    for (let i = 0; i < 5; i++) fireEvent.click(zoomIn);

    const scaled = screen.getByTitle("Resume").parentElement!;
    expect(scaled).toHaveStyle({ transform: "scale(1.5)" });
    expect(scaled).toHaveClass("origin-top-left");
    expect(scaled.parentElement).toHaveStyle({ width: "150%", height: "150%" });
  });
});

describe("ProjectDescription", () => {
  it.each([true, false])("offers the rest only when the text is cut (%s)", (cut) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private cb: () => void) {}
        observe() {
          this.cb();
        }
        disconnect() {}
      },
    );
    const height = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockReturnValue(cut ? 90 : 0);
    render(<ProjectDescription title="Physics" text="long" />);
    height.mockRestore();

    const toggle = screen.queryByRole("button", { name: "Show more: Physics" });
    if (!cut) return expect(toggle).toBeNull();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("long")).toHaveClass("line-clamp-3");
    fireEvent.click(toggle!);
    expect(screen.getByRole("button", { name: "Show less: Physics" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("long")).not.toHaveClass("line-clamp-3");
  });
});

describe("ProjectDescription measurement", () => {
  it("ignores a rounding pixel and measures again after a font swap", async () => {
    let swapped = () => {};
    vi.spyOn(document.fonts, "ready", "get").mockReturnValue(
      new Promise((resolve) => (swapped = () => resolve(document.fonts))),
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private cb: () => void) {}
        observe() {
          this.cb();
        }
        disconnect() {}
      },
    );
    const height = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockReturnValue(1);
    render(<ProjectDescription title="Physics" text="long" />);
    expect(screen.queryByRole("button")).toBeNull();

    height.mockReturnValue(21);
    await act(async () => swapped());
    expect(screen.getByRole("button", { name: "Show more: Physics" })).toBeVisible();
    vi.restoreAllMocks();
  });
});

describe("Contact form", () => {
  it.each(["Your name", "Your message"])("refuses spaces alone in %s", (label) => {
    render(<Contact resumeUrl="/cv.pdf" />);
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: label });
    fireEvent.input(field, { target: { value: "   " } });
    expect(field.checkValidity()).toBe(false);
    fireEvent.input(field, { target: { value: " hi " } });
    expect(field.checkValidity()).toBe(true);
  });
});

describe("server HTML", () => {
  it.each([
    ["Skills", <SkillMap key="s" />, ["Claude Agent SDK", "PostgreSQL"]],
    [
      "Contact",
      <Contact key="c" resumeUrl="/cv.pdf" />,
      ["mailto:", "linkedin.com/in/", "github.com/"],
    ],
  ])(
    "%s carries its content and hydrates without a mismatch",
    async (_, node, texts) => {
      const container = document.createElement("div");
      container.innerHTML = renderToString(node);
      for (const text of texts) expect(container.innerHTML).toContain(text);

      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const onRecoverableError = vi.fn();
      const root = await act(async () =>
        hydrateRoot(container, node, { onRecoverableError }),
      );

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(errors).not.toHaveBeenCalled();
      await act(async () => root.unmount());
      errors.mockRestore();
    },
  );

  it("links a resume that exists before /api/resume answers", () => {
    const html = renderToString(
      <ActiveSectionContextProvider>
        <Home />
      </ActiveSectionContextProvider>,
    );
    const hrefs = [...html.matchAll(/href="(\/resume\/[^"]+)"/g)].map((m) => m[1]);
    // The sidebar icon, Download in About, and the card in Contact.
    expect(hrefs).toHaveLength(3);
    for (const href of hrefs) expect(existsSync(`public${href}`)).toBe(true);
  });

  it("hides nothing until JavaScript runs", () => {
    const html = renderToString(
      <ActiveSectionContextProvider>
        <Home />
      </ActiveSectionContextProvider>,
    );
    for (const text of ["Kelson Qu", "full-stack apps", "Claude Agent SDK", "Drop a message"])
      expect(html).toContain(text);
    expect(html).not.toMatch(/style="[^"]*opacity:0/);
  });

  it("says each skill's level in its text and hides the marquee", () => {
    render(<SkillMap />);
    expect(screen.getByText("PostgreSQL").closest("li")).toHaveTextContent(
      "PostgreSQL, Strong",
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
