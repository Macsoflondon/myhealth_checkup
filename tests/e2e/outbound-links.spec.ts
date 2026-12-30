import { test, expect } from "@playwright/test";

/**
 * A link that opens another site in a new tab must not hand that site a way
 * back into this page (noopener) or the address the visitor came from.
 */
for (const path of ["/compare", "/trusted-providers", "/provider/medichecks"]) {
  test(`links from ${path} to other sites are safe`, async ({ page }) => {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const links = page.locator('a[target="_blank"][href^="http"]');
    await expect(links).not.toHaveCount(0);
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
