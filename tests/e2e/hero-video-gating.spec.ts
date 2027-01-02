import { test, expect, type Page } from "./helpers/test";
import { fakeVideo } from "./helpers/fake-video";

/**
 * 2G-class visitors get photos only: no <video> element and no video
 * request at all. Reduced-motion and Save-Data visitors get the video with
 * the pause button (owner's decision, 08/12/2026). Phones (below md) play the same scenes from
 * the smaller 480p file (owner's decision, 08/12/2026).
 */

test.beforeEach(({ page }) => fakeVideo(page, { advance: true }));

const HERO_STILL = 'img[fetchpriority="high"], picture img';

function trackVideoRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (/\.(mp4|webm)(\?|$)/i.test(r.url())) urls.push(r.url());
  });
  return urls;
}

async function settle(page: Page) {
  // The video mounts after window load + idle; wait for load and one idle tick.
  await page.waitForFunction(() => document.readyState === "complete");
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const w = window as Window & {
          requestIdleCallback?: (
            cb: () => void,
            o?: { timeout: number },
          ) => number;
        };
        if (w.requestIdleCallback)
          w.requestIdleCallback(() => resolve(), { timeout: 3500 });
        else setTimeout(resolve, 1600);
      }),
  );
}

test.describe("Hero video gating", () => {
  for (const width of [360, 390, 767]) {
    test(`phone width ${width}px plays the phone video only`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await expect(page.locator(HERO_STILL).first()).toBeVisible();
      await expect(page.getByTestId("hero-stage")).toHaveAttribute(
        "data-hero-step",
        "scene-gym",
        { timeout: 15000 },
      );
      await expect(page.locator("video")).toHaveCount(1);
      // Read the sources, not the requests: Playwright's Chromium cannot
      // decode MP4 and never asks for a file it cannot play.
      const files = await page
        .locator("video source")
        .evaluateAll((all) => all.map((source) => source.getAttribute("src")));
      expect(files).toHaveLength(1);
      expect(files[0]).toContain("hero-video-mobile");
    });
  }

  test("reduced motion at desktop width still plays the video", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.getByTestId("hero-stage")).toHaveAttribute(
      "data-hero-mode",
      "video",
    );
    await expect(page.locator("video")).toHaveCount(1, { timeout: 15000 });
    await expect(
      page.getByRole("button", { name: "Pause hero rotation" }),
    ).toBeVisible();
  });

  test("2G at desktop width renders the still only", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", {
        configurable: true,
        get: () => ({ saveData: false, effectiveType: "2g" }),
      });
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    const videos = trackVideoRequests(page);
    await page.goto("/");
    await settle(page);
    // An empty page has no video either: the stills must be running.
    await expect(page.getByTestId("hero-stage")).toHaveAttribute(
      "data-hero-mode",
      "stills",
    );
    await expect(page.locator(HERO_STILL).first()).toBeVisible();
    await expect(page.locator("video")).toHaveCount(0);
    expect(videos).toEqual([]);
  });

  test("desktop plays the existing video as scenes, not a loop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const video = page.locator("video");
    await expect(video).toHaveCount(1, { timeout: 15000 });
    await expect(video).not.toHaveAttribute("loop", /.*/);
    await expect(page.getByTestId("hero-stage")).toHaveAttribute(
      "data-hero-step",
      "scene-gym",
    );
  });
});

test.describe("Hero sequence", () => {
  const STILLS = [
    "preventative-screening",
    "healthy-ageing",
    "cancer-screening",
    "blood-tests",
    "home-test-kits",
  ];

  test("keeps one H1 from first paint", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Compare private blood tests.",
      }),
    ).toBeVisible();
  });

  test("desktop: scene 1 plays once, then the first still holds 4 seconds", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-step", "scene-gym", {
      timeout: 15000,
    });
    await expect(stage).toHaveAttribute(
      "data-hero-step",
      "preventative-screening",
      { timeout: 12000 },
    );
    const shownAt = Date.now();
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(stage).toHaveAttribute("data-hero-step", "scene-shoelace", {
      timeout: 15000,
    });
    const held = Date.now() - shownAt;
    expect(held).toBeGreaterThanOrEqual(3400);
    expect(held).toBeLessThanOrEqual(6000);
  });

  test("desktop: the cooking scene follows the second still", async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-step", "healthy-ageing", {
      timeout: 60000,
    });
    await expect(stage).toHaveAttribute("data-hero-step", "scene-cooking", {
      timeout: 15000,
    });
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("video")).toHaveCount(1);
  });

  test("phone: each scene is followed by its still", async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-mode", "video");
    const scenes = [
      "scene-gym",
      "scene-shoelace",
      "scene-cooking",
      "scene-bench",
      "scene-phone",
    ];
    for (const [i, scene] of scenes.entries()) {
      await expect(stage).toHaveAttribute("data-hero-step", scene, {
        timeout: 15000,
      });
      await expect(stage).toHaveAttribute("data-hero-step", STILLS[i] ?? "", {
        timeout: 12000,
      });
    }
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("video")).toHaveCount(1);
  });

  test("pause control stops and restarts the rotation", async ({ page }) => {
    test.setTimeout(60000);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", {
        configurable: true,
        get: () => ({ saveData: false, effectiveType: "2g" }),
      });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-mode", "stills");
    // The button is hidden until reached with the keyboard.
    await page.getByRole("button", { name: "Pause hero rotation" }).focus();
    await page.keyboard.press("Enter");
    await expect(stage).toHaveAttribute("data-hero-running", "false");
    // Longer than one hold: the step must not change while paused.
    await page.waitForTimeout(13000);
    await expect(stage).toHaveAttribute("data-hero-step", "first-photo");
    await page.getByRole("button", { name: "Play hero rotation" }).click();
    await expect(stage).toHaveAttribute(
      "data-hero-step",
      "preventative-screening",
      { timeout: 14000 },
    );
  });

  test("reduced motion on 2G: stills rotate without video or zoom", async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", {
        configurable: true,
        get: () => ({ saveData: false, effectiveType: "2g" }),
      });
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-mode", "stills");
    await expect(
      page.getByRole("button", { name: "Pause hero rotation" }),
    ).toBeVisible();
    await expect(stage).toHaveAttribute(
      "data-hero-step",
      "preventative-screening",
      { timeout: 14000 },
    );
    await expect(page.locator("video")).toHaveCount(0);
    await expect(page.locator(".hero-kit-zoom")).toHaveCount(0);
  });
});
