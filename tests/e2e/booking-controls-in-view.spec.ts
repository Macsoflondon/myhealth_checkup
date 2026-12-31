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
  test.setTimeout(180_000);
  await page.goto("/tests/thyroid", { waitUntil: "domcontentloaded" });
  const addresses = await page
    .locator('a[href^="/provider/"][href*="/tests/"]')
    .evaluateAll((all) => [
      ...new Set(all.map((link) => link.getAttribute("href")!)),
    ]);
  expect(addresses.length).toBeGreaterThan(0);

  // Not every test is sold by two providers, and the page asks for the others
  // once it runs: look until one page compares.
  const compared = page.getByRole("heading", { name: /^Compare prices for/ });
  for (const address of addresses.slice(0, 15)) {
    await page.goto(address, { waitUntil: "domcontentloaded" });
    const found = await compared
      .waitFor({ timeout: 6_000 })
      .then(() => true)
      .catch(() => false);
    if (found) break;
  }
  await expect(compared).toBeVisible();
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
