import { test, expect, type Page } from "./helpers/test";
import { expectPageWorks } from "./helpers/page-works";

/**
 * Every call to action leads to a page that works. For each screen the links a
 * visitor sees are collected in the browser, then each address is asked for:
 * it must answer without an error and with a main heading. Pages are rendered
 * on the server, so the answer holds what the visitor gets.
 */
const CTA_TEXT =
  /(compare|quiz|find|view|explore|browse|start|get started|see |take |book|discover|learn)/i;

const SCREENS = [
  "/",
  "/compare",
  "/compare/symptoms",
  "/compare/goals",
  "/at-home-tests",
  "/wellness",
  "/test-categories",
  // /find-test is a button-driven quiz with no link CTAs, so it is not listed.
  "/trusted-providers",
  "/tests/cancer",
  "/tests/womens-health",
  "/popular-tests",
  "/guides",
  "/blog",
  "/how-it-works",
] as const;

/** The main heading of the two pages that stand in for one that failed. */
const FAILED_HEADING = /<h1[^>]*>\s*(?:This page didn|We could not load)/;

/** A listing holds up to 200 links to test pages, which are one route. */
const TEST_PAGE = /^\/provider\/[^/]+\/tests\//;
const TEST_PAGES_PER_SCREEN = 3;

async function ctaLinks(page: Page): Promise<string[]> {
  const links = await page.$$eval("a[href]", (all) =>
    all.map((link) => ({
      href: (link.getAttribute("href") ?? "").split("#")[0] ?? "",
      text: (link.textContent ?? link.getAttribute("aria-label") ?? "").trim(),
    })),
  );
  const hrefs = links
    // /api/ addresses count a provider click and lead to the provider's site.
    .filter(({ href }) => /^\/(?!\/|api\/)/.test(href))
    .filter(({ text }) => CTA_TEXT.test(text))
    .map(({ href }) => href);
  let testPages = 0;
  return [...new Set(hrefs)].filter(
    (href) => !TEST_PAGE.test(href) || ++testPages <= TEST_PAGES_PER_SCREEN,
  );
}

/** Addresses this worker has seen work: the same link is on many screens. */
const working = new Set<string>();

test.describe("Links on each screen", () => {
  test.skip(({ isMobile }) => isMobile, "the answer is the same on a phone");

  for (const screen of SCREENS) {
    test(`call-to-action links on ${screen} lead to a page`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.goto(screen, { waitUntil: "domcontentloaded" });
      await expect(page.locator("h1")).not.toHaveCount(0);

      const links = await ctaLinks(page);
      expect(links.length, `no links found on ${screen}`).toBeGreaterThan(0);

      const broken: string[] = [];
      for (const href of links.filter((link) => !working.has(link))) {
        const response = await page.request.get(href, { timeout: 60_000 });
        if (response.status() >= 400)
          broken.push(`${href} answered ${response.status()}`);
        else if (!/<h1[\s>]/.test(await response.text()))
          broken.push(`${href} has no main heading`);
        // A page whose data could not be read answers 200 with a heading.
        else if (
          response.headers()["x-mhc-degraded"] ||
          FAILED_HEADING.test(await response.text())
        )
          broken.push(`${href} says that something failed`);
        else working.add(href);
      }
      expect(broken).toEqual([]);
    });
  }
});

test.describe("Key calls to action", () => {
  const CANONICAL: ReadonlyArray<readonly [string, string, RegExp]> = [
    ["/", "Take the health quiz", /\/find-test/],
    ["/compare", "Compare by symptom", /\/compare\/symptoms/],
    ["/compare", "Compare by goal", /\/compare\/goals/],
  ];

  for (const [from, label, expected] of CANONICAL) {
    test(`"${label}" on ${from} navigates to ${expected}`, async ({ page }) => {
      await page.goto(from, { waitUntil: "domcontentloaded" });
      const link = page
        .getByRole("link", { name: new RegExp(label, "i") })
        .first();
      // A missing key link is a regression, so fail rather than skip.
      await expect(link).toBeVisible({ timeout: 20_000 });
      await link.click();
      await expect(page).toHaveURL(expected, { timeout: 20_000 });
      await expect(page.locator("h1")).not.toHaveCount(0, { timeout: 20_000 });
      await expectPageWorks(page);
    });
  }
});

test.describe("Provider short addresses", () => {
  for (const id of ["medichecks", "randox", "lola-health"]) {
    test(`/${id} leads to the provider's page`, async ({ page }) => {
      await page.goto(`/${id}`, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(new RegExp(`/provider/${id}/?$`));
      await expect(page.locator("h1")).not.toHaveCount(0);
      await expectPageWorks(page);
    });
  }
});
