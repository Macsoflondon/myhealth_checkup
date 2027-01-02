// Rules for adding a test to the catalogue and for bringing one back.
//
// A person's decision always wins. A stored test that is switched off comes
// back only when the change log proves that a job switched it off: its newest
// listing entry is "delisted_auto" and no person ever delisted it. A switched
// off test with no entry was hidden before logging began, so it counts as a
// person's decision too.
//
// Imports nothing, so Deno and Vitest both load it.

/** The product_change_log columns that say who listed or delisted a test. */
export interface ListingChange {
  provider_test_id: string;
  change_type: string;
  created_at: string;
}

/** The change types that switch a test on or off. */
export const LISTING_CHANGE_TYPES = [
  "listed_auto",
  "relisted_auto",
  "relisted_manual",
  "delisted_auto",
  "delisted_manual",
] as const;

/** Ids of the tests a job switched off, and only those. */
export function automaticallyRetired(
  changes: readonly ListingChange[],
): Set<string> {
  const newest = new Map<string, ListingChange>();
  const byHand = new Set<string>();
  const types: readonly string[] = LISTING_CHANGE_TYPES;
  for (const change of changes) {
    if (!types.includes(change.change_type)) continue;
    if (change.change_type === "delisted_manual")
      byHand.add(change.provider_test_id);
    const held = newest.get(change.provider_test_id);
    if (!held || Date.parse(change.created_at) >= Date.parse(held.created_at))
      newest.set(change.provider_test_id, change);
  }
  return new Set(
    [...newest]
      .filter(
        ([id, change]) =>
          change.change_type === "delisted_auto" && !byHand.has(id),
      )
      .map(([id]) => id),
  );
}

/**
 * Two names for the same product: only case, spacing, punctuation and trade
 * marks may differ. Every word counts, single letters and digits too, because
 * "PrenatalSAFE 3" and "PrenatalSAFE 5" are different tests at different
 * prices.
 */
export function sameNameKey(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}+]+/gu, " ")
    .trim();
}

/** Titles that name something other than a test. */
const NOT_A_TEST: ReadonlyArray<[RegExp, string]> = [
  [/gift ?cards?/i, "a gift card"],
  [/\b(?:mri|mrcp|x-?rays?|ultrasound|dexa)\b|\bscans?\b/i, "a scan"],
  [/\bvaccin/i, "a vaccine"],
  [/\b(?:consultations?|appointments?|microsuction)\b/i, "a service"],
  [/\b(?:ecg|holter)\b/i, "a heart recording"],
  [/\bcourses?\b|\btraining\b/i, "a course"],
  [
    /\b(?:membership|subscription|deposit|cancellation|recharge)\b/i,
    "a payment or subscription",
  ],
  [
    /\blancets?\b|\btubes?\b|\breplacement (?:kit|tube)s?\b|\bcollection kit\b/i,
    "a spare part or collection kit",
  ],
  [/\badd-?\s?ons?\b/i, "an add-on to another test"],
];

/** A treatment, unless the title is a test for people who take it. */
const TREATMENT = /\b(?:injections?|infusions?|supplements?|capsules)\b/i;

/** What the title says a product is when it is not a test, or null. */
export function notATestTitle(title: string): string | null {
  const named = NOT_A_TEST.find(([pattern]) => pattern.test(title))?.[1];
  if (named) return named;
  return TREATMENT.test(title) && !/\btests?\b/i.test(title)
    ? "a treatment"
    : null;
}

/** The section key resolve_canonical_category() derives from a label. */
export function sectionKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A listed test that took its provider's new name. */
export interface Rename {
  test_id: string;
  from: string;
  to: string;
}

/** The longest name stored. A longer one is a page title, not a product name. */
const NAME_LIMIT = 200;

/**
 * Endings the hourly job sanitize_popular_provider_tests() cuts off a stored
 * name. They are cut here too, or the job and the sync would rename the test
 * back and forth.
 */
const SHOP_ENDING =
  /\s*\|\s*(?:Book Online today|Lola Health).*$|\s*[—-]\s*\d+\s*Biomarkers.*$|\s*-\s*A Comprehensive Blood Test.*$/i;

/**
 * The name to store when the provider now calls a listed test something else,
 * or null when the stored name stands. Another dash, apostrophe, space or
 * capital is the same name.
 */
export function providerRename(
  stored: string | null | undefined,
  stated: string | null | undefined,
): string | null {
  const name = (stated ?? "")
    .replace(/\s+/g, " ")
    .replace(SHOP_ENDING, "")
    .trim();
  const key = sameNameKey(name);
  return !key || name.length > NAME_LIMIT || key === sameNameKey(stored)
    ? null
    : name;
}

/**
 * No sale moves a price this many times over, up or down. One test can be sold
 * in another form. Most of them at once are in another unit, such as pence.
 */
const OTHER_UNIT = 3;
const FEW_PRICES = 3;
/** Pounds and pence are 100 times apart: so few tests need no more proof. */
const PLAINLY_ANOTHER_UNIT = 50;

/**
 * Why the price of this one test is not written in a run whose other prices are
 * right, or null when it may be. No product sells for fifty times more or less
 * than it did: the provider made a slip, or we read another amount.
 */
export function priceRefused(pair: PricePair): string | null {
  return timesApart(pair) > PLAINLY_ANOTHER_UNIT
    ? `The provider's price went from £${Number(pair.held)} to £${pair.next}. That is too far to be right, so it was not written. Check the page.`
    : null;
}

/**
 * How every sentence about a held run ends. Crux Control and the alert email
 * find a held run by "no price was written" in its problems
 * (private.sync_problem() and runProblem() in price-sync-message.ts). Change it
 * here and there together.
 */
export const PRICES_HELD = "no price was written and no test was added";

/** A stored price and the one a run read for the same test. */
export interface PricePair {
  held: unknown;
  next: number;
}

const timesApart = ({ held, next }: PricePair): number => {
  const before = Number(held);
  return before > 0 && next > 0 ? Math.max(next / before, before / next) : 1;
};

/** Tests this many times apart in price do not all come to cost the same. */
const APART = 2;

/**
 * The one amount most tests moved to, or null. A page layout that puts a fee, a
 * banner or a related test before the price gives every test that amount, and it
 * can sit well within three times of most prices. A shop that prices like tests
 * alike moves tests that cost about the same.
 */
function oneAmountForAll(
  read: readonly PricePair[],
): { amount: number; tests: number } | null {
  const movedTo = new Map<number, number[]>();
  for (const { held, next } of read) {
    const before = Number(held);
    if (!(before > 0 && next > 0) || Math.abs(before - next) < 0.005) continue;
    movedTo.set(next, [...(movedTo.get(next) ?? []), before]);
  }
  for (const [amount, before] of movedTo)
    if (
      before.length > FEW_PRICES &&
      before.length > read.length / 2 &&
      Math.max(...before) >= Math.min(...before) * APART
    )
      return { amount, tests: before.length };
  return null;
}

/**
 * Why none of these prices is written, or null when they may be. Two things
 * put a run in doubt: most tests moved to one amount, or more than half of the
 * prices look like another unit, and they are more than three or each of them
 * is plainly one. More than three that plainly are one need no majority.
 */
export function pricesInDoubt(read: readonly PricePair[]): string | null {
  const same = oneAmountForAll(read);
  if (same)
    return `${same.tests} of ${read.length} tests with different prices now all read as £${same.amount}: we may be reading another amount on the page, so ${PRICES_HELD}`;
  const moved = read.map(timesApart).filter((times) => times > OTHER_UNIT);
  const plain = moved.filter((times) => times > PLAINLY_ANOTHER_UNIT).length;
  return plain > FEW_PRICES ||
    (moved.length > read.length / 2 &&
      (moved.length > FEW_PRICES || plain === moved.length))
    ? `${moved.length} of ${read.length} prices are over ${OTHER_UNIT} times higher or lower than the ones we hold: their format may have changed, so ${PRICES_HELD}`
    : null;
}

/** What a person reads about a product that newPriceInDoubt() holds back. */
export const NEW_PRICE_IN_DOUBT =
  "its price is far from every price we hold for this provider, and no listed test was read beside it to check the format";

/**
 * Whether a new product waits for a person. A run that read a listed test has
 * checked the format of its prices. One that read none, such as a page of a
 * feed that holds none of ours, has only the catalogue to go by: a price over
 * three times the dearest, or under a third of the cheapest, may be in another
 * unit.
 */
export function newPriceInDoubt(
  price: number,
  read: number,
  held: ReadonlyArray<number | string | null>,
): boolean {
  const prices = held.map(Number).filter((value) => value > 0);
  return (
    read === 0 &&
    prices.length > FEW_PRICES &&
    (price > Math.max(...prices) * OTHER_UNIT ||
      price < Math.min(...prices) / OTHER_UNIT)
  );
}
