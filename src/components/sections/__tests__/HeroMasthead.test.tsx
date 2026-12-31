import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HeroMasthead from "@/components/sections/HeroMasthead";
import {
  HERO_CROSSFADE_MS,
  HERO_STEPS,
  HERO_STILL_HOLD_MS,
  heroCopyKey,
  heroSequence,
  nextHeroIndex,
} from "@/components/sections/hero-slides";

vi.mock("@/components/layout/BrowseByCategoryBar", () => ({
  default: () => null,
}));
vi.mock("@/components/layout/DesktopCategoryToolbar", () => ({
  DesktopCategoryToolbar: () => null,
}));

const STILL_ORDER = [
  "preventative-screening",
  "healthy-ageing",
  "cancer-screening",
  "blood-tests",
  "home-test-kits",
];

/** A 2G-class connection keeps a visitor on the stills at any width. */
function setSlowConnection(on: boolean) {
  Object.defineProperty(navigator, "connection", {
    configurable: true,
    get: () => (on ? { saveData: false, effectiveType: "2g" } : undefined),
  });
}

function setMedia(matching: readonly string[]) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: matching.includes(query),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

const stage = () => screen.getByTestId("hero-stage");
/** Advances in small slices so React renders between timer ticks. */
const tick = (ms: number) => {
  for (let done = 0; done < ms; done += 200) {
    act(() => {
      vi.advanceTimersByTime(Math.min(200, ms - done));
    });
  }
};

describe("hero sequence data", () => {
  it("runs the ten approved steps in order", () => {
    expect(HERO_STEPS.map((s) => `${s.kind}:${s.id}`)).toEqual([
      "video:scene-gym",
      "still:preventative-screening",
      "video:scene-shoelace",
      "still:healthy-ageing",
      "video:scene-cooking",
      "still:cancer-screening",
      "video:scene-bench",
      "still:blood-tests",
      "video:scene-phone",
      "still:home-test-kits",
    ]);
  });

  it("plays the five scenes of the original video in its own order", () => {
    const scenes = HERO_STEPS.flatMap((s) =>
      s.kind === "video" ? [[s.start, s.end]] : [],
    );
    expect(scenes).toEqual([
      [0, 5],
      [5, 10],
      [10, 15],
      [15, 20],
      [20, 24],
    ]);
  });

  it("holds every still for 4 seconds and crossfades in about 600 ms", () => {
    expect(HERO_STILL_HOLD_MS).toBe(4_000);
    expect(HERO_CROSSFADE_MS).toBe(600);
    for (const step of HERO_STEPS) {
      if (step.kind === "still") expect(step.holdMs).toBe(4_000);
    }
  });

  it("follows every video scene with a still", () => {
    HERO_STEPS.forEach((step, i) => {
      expect(step.kind).toBe(i % 2 === 0 ? "video" : "still");
    });
  });

  it("the kit photo is the last still, with its own copy and slow zoom", () => {
    const kit = HERO_STEPS[9];
    expect(kit?.kind).toBe("still");
    if (kit?.kind !== "still") return;
    expect(kit.id).toBe("home-test-kits");
    expect(kit.copy.headlineLines).toEqual([
      "Home test kits,",
      "side by side.",
    ]);
    expect(kit.zoom).toBe(true);
    expect(heroCopyKey(kit)).toBe("home-test-kits");
  });

  it("every video scene keeps the H1 block", () => {
    for (const step of HERO_STEPS) {
      if (step.kind === "video") expect(heroCopyKey(step)).toBe("main");
    }
  });

  it("places copy left for steps 2, 4 and 6 and right for 8 and 9", () => {
    const sides = heroSequence(false).flatMap((s) =>
      s.kind === "still" ? [s.copy.align] : [],
    );
    expect(sides).toEqual(["left", "left", "left", "right", "right"]);
  });

  it("gives every still alt text", () => {
    for (const step of HERO_STEPS) {
      if (step.kind === "still")
        expect(step.image.alt.length).toBeGreaterThan(15);
    }
  });

  it("drops the video scenes when video is not allowed", () => {
    expect(heroSequence(false).map((s) => s.id)).toEqual(STILL_ORDER);
    expect(heroSequence(true)).toHaveLength(10);
  });

  it("loops back to the first step", () => {
    expect(nextHeroIndex(-1, 10)).toBe(0);
    expect(nextHeroIndex(9, 10)).toBe(0);
    expect(nextHeroIndex(4, 5)).toBe(0);
  });
});

describe("HeroMasthead", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    setSlowConnection(false);
    vi.useRealTimers();
  });

  it("keeps exactly one H1 through the whole rotation", () => {
    setMedia([]);
    setSlowConnection(true);
    render(<HeroMasthead />);
    for (let i = 0; i < 7; i += 1) {
      const headings = screen.getAllByRole("heading");
      expect(headings).toHaveLength(1);
      expect(headings[0]?.tagName).toBe("H1");
      expect(headings[0]?.textContent?.replace(/\s+/g, " ").trim()).toBe(
        "Compare private blood tests.",
      );
      tick(HERO_STILL_HOLD_MS);
    }
  });

  it("has no live region, so rotations are not announced", () => {
    setMedia([]);
    setSlowConnection(true);
    const { container } = render(<HeroMasthead />);
    expect(container.querySelector("[aria-live]")).toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("phones play the scenes from the smaller phone file", () => {
    setMedia([]);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(
      () => undefined,
    );
    const { container } = render(<HeroMasthead />);
    tick(2000);
    expect(stage().dataset["heroMode"]).toBe("video");
    expect(stage().dataset["heroStep"]).toBe("scene-gym");
    const sources = [...container.querySelectorAll("video source")].map((s) =>
      s.getAttribute("src"),
    );
    expect(sources).toHaveLength(1);
    expect(sources[0]).toContain("hero-video-mobile");
  });

  it("2G visitors get the stills only, with no video", () => {
    setMedia([]);
    setSlowConnection(true);
    const { container } = render(<HeroMasthead />);
    expect(stage().dataset["heroMode"]).toBe("stills");
    expect(stage().dataset["heroStep"]).toBe("first-photo");
    tick(HERO_STILL_HOLD_MS - 400);
    expect(stage().dataset["heroStep"]).toBe("first-photo");
    for (const id of [...STILL_ORDER, STILL_ORDER[0]]) {
      tick(HERO_STILL_HOLD_MS);
      expect(stage().dataset["heroStep"]).toBe(id);
    }
    expect(container.querySelector("video")).toBeNull();
  });

  it("loads later stills one ahead, not all at once", () => {
    setMedia([]);
    setSlowConnection(true);
    render(<HeroMasthead />);
    tick(2000);
    const loaded = () =>
      STILL_ORDER.filter((id) =>
        screen.getByTestId(`hero-still-${id}`).querySelector("img"),
      );
    expect(loaded()).toEqual(["preventative-screening"]);
    tick(HERO_STILL_HOLD_MS);
    expect(loaded()).toEqual(["preventative-screening", "healthy-ageing"]);
  });

  it("pause stops the rotation and play resumes it", () => {
    setMedia([]);
    setSlowConnection(true);
    render(<HeroMasthead />);
    fireEvent.click(
      screen.getByRole("button", { name: "Pause hero rotation" }),
    );
    expect(stage().dataset["heroRunning"]).toBe("false");
    tick(HERO_STILL_HOLD_MS * 3);
    expect(stage().dataset["heroStep"]).toBe("first-photo");
    fireEvent.click(screen.getByRole("button", { name: "Play hero rotation" }));
    tick(HERO_STILL_HOLD_MS);
    expect(stage().dataset["heroStep"]).toBe("preventative-screening");
  });

  it("pauses while the tab is hidden", () => {
    setMedia([]);
    setSlowConnection(true);
    render(<HeroMasthead />);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    tick(HERO_STILL_HOLD_MS * 2);
    expect(stage().dataset["heroStep"]).toBe("first-photo");
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    tick(HERO_STILL_HOLD_MS);
    expect(stage().dataset["heroStep"]).toBe("preventative-screening");
  });

  it("reduced motion: the video scenes still play, with a pause button", () => {
    setMedia(["(min-width: 768px)", "(prefers-reduced-motion: reduce)"]);
    const { container } = render(<HeroMasthead />);
    tick(3000);
    expect(stage().dataset["heroMode"]).toBe("video");
    expect(container.querySelector("video")).not.toBeNull();
    expect(stage().dataset["heroStep"]).toBe("scene-gym");
    expect(
      screen.getByRole("button", { name: "Pause hero rotation" }),
    ).toBeTruthy();
  });

  it("Save-Data visitors on a normal connection still get the video", () => {
    setMedia(["(min-width: 768px)"]);
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      get: () => ({ saveData: true, effectiveType: "4g" }),
    });
    const { container } = render(<HeroMasthead />);
    tick(3000);
    expect(stage().dataset["heroMode"]).toBe("video");
    expect(container.querySelector("video")).not.toBeNull();
  });

  it("reduced motion on 2G: stills rotate with no zoom", () => {
    setMedia(["(min-width: 768px)", "(prefers-reduced-motion: reduce)"]);
    setSlowConnection(true);
    const { container } = render(<HeroMasthead />);
    tick(3000);
    expect(stage().dataset["heroMode"]).toBe("stills");
    expect(container.querySelector("video")).toBeNull();
    tick(HERO_STILL_HOLD_MS * 5);
    expect(stage().dataset["heroStep"]).toBe("home-test-kits");
    const kit = screen
      .getByTestId("hero-still-home-test-kits")
      .querySelector("img");
    expect(kit?.dataset["zoom"]).toBe("false");
    expect(kit?.className).not.toContain("hero-kit-zoom");
    expect(
      screen.getByRole("button", { name: "Pause hero rotation" }),
    ).toBeTruthy();
  });

  it("the home test kit photo zooms in stills mode without reduced motion", () => {
    setMedia([]);
    setSlowConnection(true);
    render(<HeroMasthead />);
    tick(HERO_STILL_HOLD_MS * 5);
    const kit = screen
      .getByTestId("hero-still-home-test-kits")
      .querySelector("img");
    expect(kit?.dataset["zoom"]).toBe("true");
    expect(kit?.className).toContain("hero-kit-zoom");
  });

  it("desktop mounts the existing video once the page is idle and starts at scene 1", () => {
    setMedia(["(min-width: 768px)"]);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(
      () => undefined,
    );
    const { container } = render(<HeroMasthead />);
    expect(container.querySelector("video")).toBeNull();
    tick(2000);
    expect(stage().dataset["heroMode"]).toBe("video");
    expect(container.querySelectorAll("video")).toHaveLength(1);
    expect(container.querySelector("video")?.hasAttribute("loop")).toBe(false);
    expect(stage().dataset["heroStep"]).toBe("scene-gym");
    expect(screen.getByTestId("hero-copy-main").dataset["active"]).toBe("true");
    expect(screen.getAllByText("Home test kits,")).toHaveLength(1);
    // Later stills are not downloaded ahead of time.
    expect(
      screen.getByTestId("hero-still-home-test-kits").querySelector("img"),
    ).toBeNull();
  });

  it("shows live text for each still, and links nowhere", () => {
    setMedia([]);
    setSlowConnection(true);
    render(<HeroMasthead />);
    expect(screen.getByText("Test early.")).toBeTruthy();
    expect(screen.getByText("Health checks for")).toBeTruthy();
    expect(screen.getByText("Cancer screening,")).toBeTruthy();
    expect(screen.getByText("Home test kits,")).toBeTruthy();
    // The stage linked to the live home page: a reload there, and a way out
    // of every preview.
    expect(stage().querySelector("a")).toBeNull();
  });

  it.each([
    ["phone", [], 0],
    ["desktop", ["(min-width: 768px)"], 1],
  ] as const)(
    "falls back to the stills on a %s when no video file loads",
    (_screen, media, last) => {
      setMedia(media);
      setSlowConnection(false);
      vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
      vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(
        () => undefined,
      );
      const { container } = render(<HeroMasthead />);
      tick(2000);
      const sources = container.querySelectorAll("video source");
      expect(sources).toHaveLength(last + 1);
      // The browser reports a file it cannot load on its source element. Until
      // 31/12/2026 the first refusal ended the video with the second file untried.
      sources.forEach((source, i) => {
        expect(stage().dataset["heroMode"]).toBe("video");
        if (i < last) fireEvent(source, new Event("error"));
      });
      expect(stage().dataset["heroMode"]).toBe("video");
      fireEvent(sources[last]!, new Event("error"));
      expect(stage().dataset["heroMode"]).toBe("stills");
      expect(container.querySelector("video")).toBeNull();
      tick(HERO_STILL_HOLD_MS + 200);
      expect(stage().dataset["heroStep"]).toBe("preventative-screening");
    },
  );
});
