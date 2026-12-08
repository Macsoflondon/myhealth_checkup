import { test, expect, type Page } from "@playwright/test";

/**
 * The hero video scenes are a desktop-only enhancement. Phones (below md),
 * reduced-motion visitors and Save-Data visitors get photos only: no <video>
 * element and no video request at all.
 */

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
    test(`phone width ${width}px renders the still only`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const videos = trackVideoRequests(page);
      await page.goto("/");
      await expect(page.locator(HERO_STILL).first()).toBeVisible();
      await settle(page);
      await expect(page.locator("video")).toHaveCount(0);
      expect(videos).toEqual([]);
    });
  }

  test("reduced motion at desktop width renders the still only", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 900 });
    const videos = trackVideoRequests(page);
    await page.goto("/");
    await settle(page);
    await expect(page.locator("video")).toHaveCount(0);
    expect(videos).toEqual([]);
  });

  test("Save-Data at desktop width renders the still only", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", {
        configurable: true,
        get: () => ({ saveData: true, effectiveType: "4g" }),
      });
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    const videos = trackVideoRequests(page);
    await page.goto("/");
    await settle(page);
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

  test("desktop: scene 1 plays once, then the first still holds 12 seconds", async ({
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
    expect(held).toBeGreaterThanOrEqual(11000);
    expect(held).toBeLessThanOrEqual(14000);
  });

  test("desktop: the kit scene plays as video with its own copy, H1 kept", async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-step", "scene-kit", {
      timeout: 90000,
    });
    await expect(page.getByTestId("hero-copy-home-test-kits")).toHaveAttribute(
      "data-active",
      "true",
    );
    await expect(page.getByTestId("hero-copy-main")).toHaveAttribute(
      "data-active",
      "false",
    );
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("video")).toHaveCount(1);
    await expect(stage).toHaveAttribute("data-hero-step", "scene-phone", {
      timeout: 12000,
    });
    await expect(page.getByTestId("hero-copy-main")).toHaveAttribute(
      "data-active",
      "true",
    );
  });

  test("phone: stills rotate in order with no video", async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 390, height: 844 });
    const videos = trackVideoRequests(page);
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-mode", "stills");
    for (const id of STILLS) {
      await expect(stage).toHaveAttribute("data-hero-step", id, {
        timeout: 14000,
      });
    }
    await expect(page.locator("video")).toHaveCount(0);
    expect(videos).toEqual([]);
  });

  test("pause control stops and restarts the rotation", async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const stage = page.getByTestId("hero-stage");
    await expect(stage).toHaveAttribute("data-hero-mode", "stills");
    await page.getByRole("button", { name: "Pause hero rotation" }).click();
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

  test("reduced motion: stills rotate without video or zoom", async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ reducedMotion: "reduce" });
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
