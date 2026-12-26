import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { motion } from "framer-motion";
import Providers from "@/containers/providers";
import { InfiniteSlider } from "./infinite-slider";
import { SlidingNumber } from "./sliding-number";
import { ShootingStars } from "./shooting-stars";
import { StarsBackground } from "./stars-background";

// framer-motion reads the query once per module and then follows its change event.
const media = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const query = {
    matches: false,
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) =>
      void listeners.delete(fn),
  };
  globalThis.matchMedia = (() => query) as never;
  return {
    reduce(on: boolean) {
      query.matches = on;
      listeners.forEach((fn) => fn());
    },
  };
});

let setInView: (inView: boolean) => void;
const ctx = {
  clearRect: vi.fn(),
  beginPath: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
};
const wait = (ms: number) =>
  act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  ctx.clearRect.mockClear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      target?: Element;
      constructor(cb: (entries: unknown[]) => void) {
        setInView = (isIntersecting) =>
          cb([{ isIntersecting, target: this.target }]);
      }
      observe(el: Element) {
        this.target = el;
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as never,
  );
});

afterEach(() => {
  media.reduce(false);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const sized = (width: number, height: number) =>
  vi
    .spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect")
    .mockReturnValue({ width, height } as DOMRect);

describe("StarsBackground", () => {
  it("draws every frame", async () => {
    sized(400, 400);
    render(<StarsBackground />);
    await wait(120);
    expect(ctx.clearRect.mock.calls.length).toBeGreaterThan(2);
  });

  it("draws one still frame under reduced motion", async () => {
    media.reduce(true);
    sized(400, 400);
    render(<StarsBackground />);
    await wait(120);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
  });

  it("draws nothing while hidden, as in the light theme", async () => {
    sized(0, 0);
    const { container } = render(<StarsBackground />);
    await wait(120);
    expect(container.querySelector("canvas")).toHaveClass(
      "hidden",
      "dark:block",
    );
    expect(ctx.clearRect).not.toHaveBeenCalled();
  });
});

describe("a preference changed while the page is open", () => {
  const flip = (on: boolean) => act(() => media.reduce(on));

  it("stops the stars and starts them again", async () => {
    sized(400, 400);
    render(<StarsBackground />);
    await wait(60);
    flip(true);
    ctx.clearRect.mockClear();
    await wait(100);
    expect(ctx.clearRect).not.toHaveBeenCalled();
    flip(false);
    await wait(100);
    expect(ctx.clearRect.mock.calls.length).toBeGreaterThan(2);
  });

  it("removes the shooting star in flight and brings the next", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { container } = render(<ShootingStars />);
    expect(container.querySelector("rect")).toBeInTheDocument();
    flip(true);
    expect(container.querySelector("rect")).not.toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
    flip(false);
    expect(container.querySelector("rect")).toBeInTheDocument();
  });

  it("applies to an entrance that mounts later", async () => {
    const entrance = (
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 5 }}
      >
        late
      </motion.p>
    );
    const { rerender } = render(<Providers>{null}</Providers>);
    flip(true);
    rerender(<Providers>{entrance}</Providers>);
    await wait(80);
    expect(screen.getByText("late")).toHaveStyle({ opacity: "1" });
  });
});

describe("ShootingStars", () => {
  it("leaves no timer behind on unmount", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { container, unmount } = render(<ShootingStars />);
    expect(container.querySelector("rect")).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("shows no star under reduced motion", () => {
    media.reduce(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { container } = render(<ShootingStars />);
    expect(vi.getTimerCount()).toBe(0);
    expect(container.querySelector("rect")).not.toBeInTheDocument();
  });
});

describe("InfiniteSlider", () => {
  const strip = () => screen.getAllByText("x")[0].parentElement!;
  const x = () =>
    Number(/translateX\((.+)px\)/.exec(strip().style.transform)?.[1] ?? 0);
  // The jsdom strip is 0 wide, so one loop covers half the gap.
  const mount = () =>
    render(
      <InfiniteSlider gap={2000} duration={10}>
        <i>x</i>
      </InfiniteSlider>,
    );

  it("runs only in view and resumes where it stopped", async () => {
    mount();
    await wait(80);
    expect(x()).toBe(0);

    act(() => setInView(true));
    await wait(300);
    act(() => setInView(false));
    await wait(40); // the last value reaches the style a frame later
    const stopped = x();
    expect(stopped).toBeLessThan(-10);
    await wait(80);
    expect(x()).toBe(stopped);

    act(() => setInView(true));
    await wait(40);
    expect(x()).toBeLessThan(stopped);
  });

  it("stops and resumes with the setting", async () => {
    mount();
    act(() => setInView(true));
    await wait(200);
    act(() => media.reduce(true));
    await wait(40);
    const stopped = x();
    expect(stopped).toBeLessThan(0);
    await wait(80);
    expect(x()).toBe(stopped);
    act(() => media.reduce(false));
    await wait(60);
    expect(x()).toBeLessThan(stopped);
  });

  it("does not move under reduced motion", async () => {
    media.reduce(true);
    mount();
    act(() => setInView(true));
    await wait(120);
    expect(x()).toBe(0);
  });
});

describe("Providers", () => {
  const mount = () =>
    render(
      <Providers>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 5, delay: 1 }}
        >
          entrance
        </motion.p>
      </Providers>,
    );

  it("plays an entrance", async () => {
    mount();
    await wait(80);
    expect(screen.getByText("entrance")).toHaveStyle({ opacity: "0" });
  });

  it("shows it at once under reduced motion", async () => {
    media.reduce(true);
    mount();
    await wait(80);
    expect(screen.getByText("entrance")).toHaveStyle({
      opacity: "1",
      transform: "none",
    });
  });
});

describe("SlidingNumber", () => {
  // Every digit is 10 tall, so the wheel of a settled value shows it at 0.
  const offset = () => screen.getByText("2").style.transform;
  const roll = async (beforeChange = () => {}) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private cb: () => void) {}
        observe() {
          this.cb();
        }
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      height: 10,
      width: 10,
      top: 0,
      left: 0,
      right: 10,
      bottom: 10,
      x: 0,
      y: 0,
    } as DOMRect);
    const { rerender } = render(<SlidingNumber value={1} />);
    await wait(400);
    expect(offset()).toBe("translateY(10px)");
    act(beforeChange);
    rerender(<SlidingNumber value={2} />);
    await wait(50);
  };

  it("rolls to the next digit", async () => {
    await roll();
    expect(offset()).not.toBe("none");
  });

  it("switches at once under reduced motion", async () => {
    media.reduce(true);
    await roll();
    expect(offset()).toBe("none");
  });

  it("switches at once when the setting changes while it runs", async () => {
    await roll(() => media.reduce(true));
    expect(offset()).toBe("none");
  });
});
