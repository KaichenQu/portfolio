import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import KeepOpen from "./keep-open";

const page = () => (
  <>
    <a href="#m-2026-11">Nov</a>
    <main data-folds>
      <details id="m-2026-12" open>
        <summary>Dec</summary>
      </details>
      <details id="m-2026-11">
        <summary>Nov</summary>
      </details>
    </main>
    <KeepOpen />
  </>
);
const open = () =>
  [...document.querySelectorAll("details[open]")].map((fold) => fold.id);

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", "/blog");
  Element.prototype.scrollIntoView = vi.fn();
});

describe("KeepOpen", () => {
  it("brings back what the reader opened and closed", async () => {
    const first = render(page());
    const [dec, nov] = document.querySelectorAll("details");
    dec.open = false;
    nov.open = true;
    await waitFor(() =>
      expect(
        JSON.parse(sessionStorage.getItem("blog-open:/blog")!),
      ).toMatchObject({ "m-2026-12": false, "m-2026-11": true }),
    );
    first.unmount();

    render(page());
    expect(open()).toEqual(["m-2026-11"]);
  });

  it("hands the skip link's target the focus, not a fold line inside it", () => {
    render(
      <>
        <a href="#index-notes">Skip</a>
        <main data-folds>
          <div id="index-notes" tabIndex={-1}>
            <details id="m-2026-12">
              <summary>Dec</summary>
            </details>
          </div>
        </main>
        <KeepOpen />
      </>,
    );
    fireEvent.click(screen.getByRole("link", { name: "Skip" }));
    expect(document.activeElement?.id).toBe("index-notes");
  });

  it("opens the year around the month too", () => {
    render(
      <>
        <a href="#m-2025-11">Nov</a>
        <main data-folds>
          <details id="y-2025">
            <summary>2025</summary>
            <details id="m-2025-11">
              <summary>Nov</summary>
            </details>
          </details>
        </main>
        <KeepOpen />
      </>,
    );
    fireEvent.click(screen.getByRole("link", { name: "Nov" }));
    expect(open()).toEqual(["y-2025", "m-2025-11"]);
  });

  it("opens the month a link names, without a history entry", () => {
    render(page());
    const before = history.length;
    // False: the native jump was prevented.
    expect(fireEvent.click(screen.getByRole("link", { name: "Nov" }))).toBe(
      false,
    );
    expect(open()).toEqual(["m-2026-12", "m-2026-11"]);
    expect(history.length).toBe(before);
    expect(location.hash).toBe("");
  });
});
