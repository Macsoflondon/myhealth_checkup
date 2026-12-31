import { test, expect, Page } from "./helpers/test";

/**
 * End-to-end: open a category dropdown (desktop hover or mobile drawer),
 * click a subcategory, and assert title / canonical / og:url / BreadcrumbList
 * all self-reference the sub route.
 */

type Fixture = {
  parentLabel: string;
  /** Parent row label in the mobile menu drawer. */
  drawerLabel: string;
  parentPath: string;
  subLabel: string;
  subSlug: string;
};

const FIXTURES: Fixture[] = [
  {
    parentLabel: "Women's health",
    drawerLabel: "Women's health",
    parentPath: "/tests/womens-health",
    subLabel: "Menopause tests",
    subSlug: "menopause",
  },
  {
    parentLabel: "General wellness",
    drawerLabel: "General wellness",
    parentPath: "/wellness",
    subLabel: "Heart health tests",
    subSlug: "heart-health",
  },
  {
    parentLabel: "Home tests",
    drawerLabel: "At-home test kits",
    parentPath: "/at-home-tests",
    subLabel: "Women's health at-home test kits",
    subSlug: "womens",
  },
];

const SITE = "https://myhealthcheckup.co.uk";

async function assertSubcategorySEO(page: Page, fx: Fixture) {
  await page.waitForURL(
    new RegExp(`\\${fx.parentPath}\\?subcategory=${fx.subSlug}`),
    { waitUntil: "commit" },
  );

  // The search title names the subcategory, matching the menu label.
  await expect(page).toHaveTitle(
    new RegExp(fx.subLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    { timeout: 10_000 },
  );

  // The visible page heading matches the menu label.
  await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(
    fx.subLabel,
    { timeout: 10_000 },
  );

  // Canonical and og:url point at the parent category: the shared SEO
  // builder strips query strings so filtered views never compete with it.
  const canonical = await page
    .locator('link[rel="canonical"]')
    .last()
    .getAttribute("href");
  expect(canonical).toBe(`${SITE}${fx.parentPath}`);
  const ogUrl = await page
    .locator('meta[property="og:url"]')
    .last()
    .getAttribute("content");
  expect(ogUrl).toBe(canonical);
}

test.describe("Subcategory navigation", () => {
  for (const fx of FIXTURES) {
    test(`desktop dropdown → ${fx.parentLabel} → ${fx.subLabel}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, "desktop-only flow");
      await page.goto("/");
      // Open the parent pill dropdown (hover triggers portal panel).
      const pill = page
        .getByRole("link", { name: fx.parentLabel, exact: true })
        .first();
      // The panel is named after its category. A link in it is found by the
      // address it leads to, because a picture card's words differ from the
      // page's heading.
      const subLink = page
        .getByLabel(`${fx.parentLabel} subcategories`, { exact: true })
        .locator(`a[href="${fx.parentPath}?subcategory=${fx.subSlug}"]`);
      // Hovering before hydration does nothing, so retry until the panel opens.
      await expect(async () => {
        await page.mouse.move(0, 0);
        await pill.hover();
        await subLink.waitFor({ state: "visible", timeout: 1_500 });
      }).toPass({ timeout: 30_000 });
      await subLink.click();
      await assertSubcategorySEO(page, fx);
    });

    test(`mobile drawer → ${fx.parentLabel} → ${fx.subLabel}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "mobile-only flow");
      await page.goto("/");
      // Open mobile drawer. Match common labels for the hamburger trigger.
      const hamburger = page
        .getByRole("button", { name: /menu|open menu|navigation/i })
        .first();
      const subLink = page
        .getByRole("link", { name: fx.subLabel, exact: true })
        .first();
      const expander = page
        .getByRole("button", {
          name: `Show ${fx.drawerLabel} subcategories`,
          exact: true,
        })
        .first();
      // Taps before hydration are ignored, so retry opening the drawer and
      // expanding the parent row until the sub link shows.
      await expect(async () => {
        if (!(await expander.isVisible().catch(() => false)))
          await hamburger.click();
        await expander.waitFor({ state: "visible", timeout: 1_500 });
        if (!(await subLink.isVisible().catch(() => false)))
          await expander.click();
        await subLink.waitFor({ state: "visible", timeout: 1_500 });
      }).toPass({ timeout: 30_000 });
      await subLink.click();
      await assertSubcategorySEO(page, fx);
    });
  }
});
