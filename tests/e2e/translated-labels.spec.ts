import { test, expect } from "@playwright/test";
import {
  FALLBACK_LABELS,
  NON_ENGLISH_LANGUAGES,
} from "../../src/i18n/fallbackLabels";

/**
 * A signed-out visitor who picked another language sees the two buttons of a
 * test card in it. AutoTranslatePage swaps them from the built-in list, without
 * asking the translate function.
 */
const PAGE = "/tests/thyroid";

for (const language of NON_ENGLISH_LANGUAGES) {
  test(`test cards show ${language} buttons`, async ({ page }) => {
    let asked = 0;
    await page.route("**/functions/v1/translate", async (route) => {
      asked += 1;
      await route.abort();
    });
    await page.addInitScript((code) => {
      window.localStorage.setItem("i18nextLng", code);
    }, language);
    await page.goto(PAGE, { waitUntil: "domcontentloaded" });

    const labels = FALLBACK_LABELS[language];
    for (const english of ["Compare", "Book"]) {
      const translated = labels[english];
      expect(translated, `${english} in ${language}`).toBeTruthy();
      await expect(
        page.getByText(translated!, { exact: true }).first(),
        `"${translated}" on ${PAGE}`,
      ).toBeAttached({ timeout: 30_000 });
      await expect(
        page.locator("button, a").filter({
          hasText: new RegExp(`^\\s*${english}\\s*$`),
        }),
        `"${english}" left in English`,
      ).toHaveCount(0);
    }
    expect(asked, "calls to the translate function").toBe(0);
  });
}
