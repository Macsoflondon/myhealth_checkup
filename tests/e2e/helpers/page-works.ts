import { expect, type Page } from "@playwright/test";

/**
 * The words of every page or section that failed: the error card, the page
 * behind a loader that threw, and a list that could not be read. Most of them
 * come with a status of 200, a header, a footer and a main heading, so no
 * check of those finds them. browser-tests.test.ts holds the site's sentences
 * to this pattern.
 */
export const FAILED =
  /went wrong|page didn.t load|(?:could not|couldn.t) (?:load|search)|could not be read/i;

/** Nothing on the page says that it, or a part of it, failed. */
export async function expectPageWorks(page: Page) {
  await expect(
    page.getByText(FAILED),
    `${page.url()} says that something failed`,
  ).toHaveCount(0);
}
