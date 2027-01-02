import { test, expect } from "./helpers/test";
import { expectPageWorks } from "./helpers/page-works";

/**
 * Every public page below renders without an uncaught error, with a title and
 * one main heading a search engine can use. The comparison pages have their
 * own check in render-smoke.spec.ts.
 */
const ROUTES = [
  "/trusted-providers",
  "/biomarker-database",
  "/faqs",
  "/about",
  "/contact",
  "/how-it-works",
  "/how-we-rank",
  "/about/medical-review",
  "/hidden-gap-detector",
  "/privacy-policy",
  "/terms",
  "/cookies",
  "/test-categories",
  "/tests/thyroid",
  "/provider/medichecks",
  "/blog/private-blood-test-cost-guide",
] as const;

for (const path of ROUTES) {
  test(`renders ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response?.status(), `HTTP status for ${path}`).toBeLessThan(400);
    // Pages may poll, so the network may never be idle: cap the wait.
    await page
      .waitForLoadState("networkidle", { timeout: 8_000 })
      .catch(() => {});

    await expect(page).toHaveTitle(/YourHealth Checkup/);
    expect((await page.title()).toLowerCase()).not.toContain("lovable");
    await expect(page.locator("h1")).not.toHaveCount(0);
    await expectPageWorks(page);
    // A page once added its own second copy of these to the server's.
    await expect(page.locator('meta[name="description"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    expect(errors, `runtime errors on ${path}`).toEqual([]);
    // A page whose catalogue read failed answers 200 with its frame and heading.
    // Last, so that a page which waits for the merge has passed all the rest.
    expect(
      response?.headers()["x-mhc-degraded"],
      `a read failed while rendering ${path}`,
    ).toBeUndefined();
  });
}
