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
      "video:scene-kit",
      "video:scene-phone",
    ]);
  });

  it("stores the six scene boundaries of the hero video", () => {
    const scenes = HERO_STEPS.flatMap((s) =>
      s.kind === "video" ? [[s.start, s.end]] : [],
    );
    expect(scenes).toEqual([
      [0, 5],
      [5, 10],
      [10, 15],
      [15, 20],
      [24, 32],
      [20, 24],
    ]);
  });

  it("holds every still for 12 seconds and crossfades in about 600 ms", () => {
    expect(HERO_STILL_HOLD_MS).toBe(12_000);
    expect(HERO_CROSSFADE_MS).toBe(600);
    for (const step of HERO_STEPS) {
      if (step.kind === "still") expect(step.holdMs).toBe(12_000);
    }
  });

  it("the kit step is a video scene with its own copy and a zooming still fallback", () => {
    const kit = HERO_STEPS[8];
    expect(kit?.kind).toBe("video");
    if (kit?.kind !== "video") return;
    expect(kit.copy?.eyebrow).toBe("At-home blood test kits");
    expect(kit.copy?.headlineLines).toEqual([
      "Home test kits,",
      "side by side.",
    ]);
    expect(kit.copy?.align).toBe("right");
    expect(kit.stillFallback?.id).toBe("home-test-kits");
    expect(kit.stillFallback?.zoom).toBe(true);
    expect(heroCopyKey(kit)).toBe("home-test-kits");
    expect(heroCopyKey(kit.stillFallback)).toBe("home-test-kits");
    const zooming = heroSequence(false).flatMap((s) =>
      s.kind === "still" && s.zoom ? [s.id] : [],
    );
    expect(zooming).toEqual(["home-test-kits"]);
  });

  it("only the kit scene swaps the H1 block out during video", () => {
    const keys = HERO_STEPS.flatMap((s) =>
      s.kind === "video" ? [heroCopyKey(s)] : [],
    );
    expect(keys).toEqual([
      "main",
      "main",
      "main",
      "main",
      "home-test-kits",
      "main",
    ]);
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
    vi.useRealTimers();
  });

  it("keeps exactly one H1 through the whole rotation", () => {
    setMedia([]);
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
    const { container } = render(<HeroMasthead />);
    expect(container.querySelector("[aria-live]")).toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("phones get the stills only, every 12 seconds, with no video", () => {
    setMedia([]);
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

  it("reduced motion at desktop width: no video, no zoom, stills still rotate", () => {
    setMedia(["(min-width: 768px)", "(prefers-reduced-motion: reduce)"]);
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

  it("the home test kit section zooms on phones without reduced motion", () => {
    setMedia([]);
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
    // One copy block for the kit, shared by the scene and its still.
    expect(screen.getAllByText("Home test kits,")).toHaveLength(1);
    // The kit photo is not downloaded when the kit plays as video.
    expect(
      screen.getByTestId("hero-still-home-test-kits").querySelector("img"),
    ).toBeNull();
  });

  it("shows live text for each still and keeps the stage link", () => {
    setMedia([]);
    render(<HeroMasthead />);
    expect(screen.getByText("Test early.")).toBeTruthy();
    expect(screen.getByText("Health checks for")).toBeTruthy();
    expect(screen.getByText("Cancer screening,")).toBeTruthy();
    expect(screen.getByText("Home test kits,")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /visit myhealthcheckup\.co\.uk/ })
        .getAttribute("href"),
    ).toBe("https://myhealthcheckup.co.uk");
  });
});
