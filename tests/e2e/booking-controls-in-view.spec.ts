import { test, expect, type Page } from "./helpers/test";

/**
 * What a visitor came for is on the screen, whole. On 31/12/2026 the price
 * table of a test page cut its Book column off on every desktop, and on a
 * phone the first suggested test's price lay outside the screen. Neither made
 * the page scroll sideways, so no check saw it.
 */

/** The matching elements that a box around them, or the screen, cuts off. */
async function cutOff(page: Page, selector: string, text: RegExp) {
  return page.locator(selector).evaluateAll((all, source) => {
    const wanted = new RegExp(source, "i");
    const seen = all.filter(
      (el) =>
        wanted.test((el.textContent ?? "").trim()) &&
        el.getClientRects().length > 0,
    );
    const cut = seen.filter((el) => {
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.right > window.innerWidth + 1) return true;
      for (let up = el.parentElement; up; up = up.parentElement) {
        if (getComputedStyle(up).overflowX === "visible") continue;
        const edge = up.getBoundingClientRect();
        if (box.left < edge.left - 1 || box.right > edge.right + 1) return true;
      }
      return false;
    });
    return {
      seen: seen.length,
      cut: cut.map((el) => (el.textContent ?? "").trim()),
    };
  }, text.source);
}

test("the price comparison on a test page shows every Book control whole", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/tests/thyroid", { waitUntil: "domcontentloaded" });
  // The table groups the tests that more than one provider sells: open the
  // first such group and go to the page of the first test in it.
  const group = page
    .getByRole("row")
    .filter({ hasText: /Click to compare [2-9] provider/ })
    .first();
  const testPage = page.getByRole("table").locator('a[href*="/tests/"]');
  // A click before React has taken over the page is lost.
  await expect(async () => {
    if ((await testPage.count()) === 0) await group.click();
    await expect(testPage.first()).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
  const address = (await testPage.first().getAttribute("href"))!;

  await page.goto(address, { waitUntil: "domcontentloaded" });
  // The page asks for the other providers once it runs.
  const compared = page.getByRole("heading", { name: /^Compare prices for/ });
  await expect(compared).toBeVisible({ timeout: 20_000 });
  const { seen, cut } = await cutOff(
    page,
    "a, button, span",
    /^(?:Book|Book now|Sold out at the provider)$/,
  );
  expect(seen).toBeGreaterThan(1);
  expect(cut).toEqual([]);
});

test("the first suggested test on a category page shows its price", async ({
  page,
}) => {
  await page.goto("/tests/thyroid", { waitUntil: "domcontentloaded" });
  const first = page.getByRole("group").filter({ hasText: "£" }).first();
  await expect(first).toBeVisible();
  const { width } = page.viewportSize()!;
  const price = await first
    .getByText(/^(?:From )?£\d/)
    .first()
    .boundingBox();
  expect(price).not.toBeNull();
  expect(price!.x).toBeGreaterThanOrEqual(0);
  expect(price!.x + price!.width).toBeLessThanOrEqual(width);
});
