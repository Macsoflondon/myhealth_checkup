import { test, expect, type Page } from "@playwright/test";

/**
 * End-to-end: open a test's details from the strip of tests on the home page,
 * add the test to compare inside the dialog, and open /compare/results with
 * that test on it.
 */

/** The strip also holds hidden copies of its first set; the role leaves them out. */
const stripButton = (page: Page) =>
  page
    .locator(".performance-marquee")
    .getByRole("button", { name: /^View details of /i })
    .first();

/** Adds the open test, closes the dialog and goes to the comparison. */
async function addAndCompare(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^\+ Compare$/ }).click();
  await expect(
    dialog.getByRole("button", { name: /In Compare/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.goto("/compare/results", { waitUntil: "domcontentloaded" });
  await page.waitForURL(/\/compare\/results\?ids=/);
}

test.beforeEach(async ({ page }) => {
  // Each test has a fresh browser profile, so the selection starts empty. The
  // key is compareStore's: clearing it on every load, as this did, would also
  // clear the selection under test when a page is loaded again.
  await page.goto("/", { waitUntil: "domcontentloaded" });
});

test.setTimeout(90_000);

test("adding a test from the detail modal lands on /compare/results with the item visible", async ({
  page,
}) => {
  // The showcase is lazily mounted once it scrolls into view.
  const detailsTrigger = stripButton(page);

  for (let i = 0; i < 20 && (await detailsTrigger.count()) === 0; i++) {
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(500);
  }

  await expect(detailsTrigger).toBeVisible({ timeout: 30_000 });

  const label = (await detailsTrigger.getAttribute("aria-label")) ?? "";
  const testName = label.replace(/^View details of /i, "").trim();
  expect(testName.length).toBeGreaterThan(0);

  // The filmstrip scrolls continuously, so the element is never "stable"
  // for a pointer click; dispatch the click event directly.
  await detailsTrigger.dispatchEvent("click");

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(testName);

  await addAndCompare(page);

  // The comparison table must render the selected test, not the empty state.
  await expect(page.getByText(/no tests selected yet/i)).toHaveCount(0);
  await expect(page.getByText(testName, { exact: false }).first()).toBeVisible({
    timeout: 15_000,
  });

  // The store backs persistence across pages — verify it holds exactly this test.
  const stored = await page.evaluate(
    () =>
      JSON.parse(
        window.localStorage.getItem("mhc:compare:v3") ?? "[]",
      ) as Array<{
        name: string;
      }>,
  );
  expect(stored).toHaveLength(1);
  expect(stored[0].name).toContain(testName.slice(0, 12));
});

test("a /compare/results deep link rehydrates the selection in a fresh session", async ({
  page,
}) => {
  const detailsTrigger = stripButton(page);
  for (let i = 0; i < 20 && (await detailsTrigger.count()) === 0; i++) {
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(500);
  }
  // The filmstrip scrolls continuously, so the element is never "stable"
  // for a pointer click; dispatch the click event directly.
  await detailsTrigger.dispatchEvent("click");
  await addAndCompare(page);

  const shareUrl = page.url();

  // Fresh session: no compareStore in localStorage, only the URL.
  await page.context().clearCookies();
  await page.goto("about:blank");
  await page.goto(shareUrl, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.removeItem("mhc:compare:v3"));
  await page.reload({ waitUntil: "domcontentloaded" });

  await expect(page.getByText(/no tests selected yet/i)).toHaveCount(0);
  const stored = await page.evaluate(async () => {
    for (let i = 0; i < 40; i++) {
      const raw = window.localStorage.getItem("mhc:compare:v3");
      if (raw && raw !== "[]") return JSON.parse(raw) as Array<{ id: string }>;
      await new Promise((r) => setTimeout(r, 500));
    }
    return [];
  });
  expect(stored).toHaveLength(1);
  expect(shareUrl).toContain(stored[0].id);
});
