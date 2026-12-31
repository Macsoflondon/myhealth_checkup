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
  const addresses = await page
    .locator('a[href^="/provider/"][href*="/tests/"]')
    .evaluateAll((all) => [
      ...new Set(all.map((link) => link.getAttribute("href")!)),
    ]);
  const id = (address: string) =>
    /\/tests\/([0-9a-f]{8}-[0-9a-f-]{27})$/.exec(address)?.[1];
  const [first, second] = addresses.filter(id);
  expect(second, "two test pages linked from /tests/thyroid").toBeTruthy();

  // Which tests are the same test changes with the listings, so this test says
  // it: the first two on the page are one group. Their rows are the real ones.
  await page.route("**/rest/v1/comparison_test_groups*", (route) => {
    const asksForGroup = route
      .request()
      .url()
      .includes(`provider_test_id=eq.${id(first!)}`);
    const sibling = {
      provider_test_id: id(second!),
      provider_id: second!.split("/")[2],
    };
    return route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(asksForGroup ? [{ group_key: "g" }] : [sibling]),
    });
  });
  await page.goto(first!, { waitUntil: "domcontentloaded" });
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
