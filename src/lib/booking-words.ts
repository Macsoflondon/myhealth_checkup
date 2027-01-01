import { isTestAddon } from "@/lib/test-addon-status";

type BookedTest = Parameters<typeof isTestAddon>[0];

interface ControlWords {
  /** What the control shows. */
  text: string;
  /** What a screen reader says: the shown words, then which test. */
  name: string;
}

/**
 * The words of every control that opens a test's page at its provider. An
 * add-on is sold only with one of the provider's panels, so no control offers
 * to book it: it reads "See this add-on at Lola Health" and opens the same
 * page. Until 01/01/2027 the add-on's page said "It cannot be ordered on its
 * own" beside a button that said "Book this test".
 *
 * `standalone` holds the surface's own words for a test that can be bought
 * alone.
 */
export function bookingWords(
  test: BookedTest,
  {
    providerName,
    testName,
    standalone,
  }: { providerName: string; testName: string; standalone: ControlWords },
): ControlWords & { isAddon: boolean } {
  if (!isTestAddon(test)) return { ...standalone, isAddon: false };
  const text = `See this add-on at ${providerName}`;
  return {
    text,
    name: `${text}: ${testName} (opens in a new tab)`,
    isAddon: true,
  };
}

/** The one line the site says about how an add-on is bought. */
export const addonPurchaseLine = (
  testName: string,
  providerName: string,
): string =>
  `You add ${testName} to one of ${providerName}'s panels on the ${providerName} website.`;
