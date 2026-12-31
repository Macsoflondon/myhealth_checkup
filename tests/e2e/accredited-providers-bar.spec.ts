/**
 * The standards row on the home page (AccreditedProvidersBar, a static grid
 * with data-testid="accreditors-mobile-grid").
 *
 * Until 31/12/2026 the row said "UKAS-accredited labs", "CQC-regulated
 * clinics" and "ISO 15189 certification" about every provider, and this test
 * demanded the three words. The accreditation record shows neither scheme for
 * three of the nine providers. The row now counts the providers the record
 * shows when the page renders, so a line about accreditation is there only
 * when the record backs it, and it is a count in the record's own wording.
 *
 * This checks that the row renders, that every line about accreditation is
 * such a count, and that the page gains no sideways scroll on a phone.
 *
 * Run with:  bunx playwright test tests/e2e/accredited-providers-bar.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:8080";

const VIEWPORTS = [
  { name: "iPhone SE (320)", width: 320, height: 568 },
  { name: "Android small (360)", width: 360, height: 800 },
  { name: "iPhone 13 (375)", width: 375, height: 812 },
  { name: "iPhone Plus/Max (414)", width: 414, height: 896 },
] as const;

const ROW = '[data-testid="accreditors-mobile-grid"]';

/** A line that speaks about accreditation or a regulator at all. */
const ABOUT_ACCREDITATION = /UKAS|CQC|ISO[ -]?15189|accredit|regulated/i;
/** The only two forms such a line may take (src/lib/provider-accreditation.ts). */
const COUNTED =
  /^[1-9]\d* (?:provider uses|providers use) a UKAS-accredited laboratory$|^[1-9]\d* (?:provider is|providers are) registered with the CQC$/;

for (const vp of VIEWPORTS) {
  test(`AccreditedProvidersBar @ ${vp.name}: counted lines only, no overflow`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
    });
    const page = await ctx.newPage();
    await page.goto(BASE_URL + "/");
    await page.waitForSelector(ROW, { timeout: 10_000 });

    // 1. The row holds its lines.
    const lines = (await page.locator(`${ROW} h3`).allInnerTexts()).map(
      (line) => line.replace(/\s+/g, " ").trim(),
    );
    expect(
      lines.filter(Boolean).length,
      `${vp.name}: the standards row is empty`,
    ).toBeGreaterThanOrEqual(3);

    // 2. A line about accreditation is a count from the record, never a
    //    claim about every provider.
    expect(
      lines.filter(
        (line) => ABOUT_ACCREDITATION.test(line) && !COUNTED.test(line),
      ),
      `${vp.name}: a line makes a claim the record does not count`,
    ).toEqual([]);

    // 3. Page-level horizontal scroll guard.
    // wait briefly for layout/fonts to stabilise
    await page.waitForTimeout(200);
    const bodyOverflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(
      bodyOverflow.scrollW,
      `${vp.name}: page has horizontal scroll`,
    ).toBeLessThanOrEqual(bodyOverflow.clientW + 1);

    await ctx.close();
  });
}
