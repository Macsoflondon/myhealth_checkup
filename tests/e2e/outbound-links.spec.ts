import { test, expect } from "./helpers/test";

/** The first test page linked from the thyroid listing: it holds the Book links. */
const FIRST_TEST = "the first test page";

/**
 * A link that opens another site in a new tab must not hand that site a way
 * back into this page (noopener) or the address the visitor came from.
 */
for (const path of [FIRST_TEST, "/trusted-providers", "/provider/medichecks"]) {
  test(`links from ${path} to other sites are safe`, async ({ page }) => {
    let address = path;
    if (path === FIRST_TEST) {
      await page.goto("/tests/thyroid", { waitUntil: "domcontentloaded" });
      const first = page.locator('a[href^="/provider/"][href*="/tests/"]');
      address = (await first.first().getAttribute("href"))!;
    }
    await page.goto(address, { waitUntil: "domcontentloaded" });
    const links = page.locator('a[target="_blank"][href^="http"]');
    // The footer's three social links are on every page, an error page too,
    // so the page's own part must hold one.
    await expect(
      page.locator('main a[target="_blank"][href^="http"]'),
    ).not.toHaveCount(0);
    const unsafe = await links.evaluateAll((all) =>
      all
        .filter((link) => {
          const rel = (link.getAttribute("rel") ?? "").split(/\s+/);
          return !rel.includes("noopener") || !rel.includes("noreferrer");
        })
        .map((link) => link.outerHTML.slice(0, 200)),
    );
    expect(unsafe).toEqual([]);
  });
}
