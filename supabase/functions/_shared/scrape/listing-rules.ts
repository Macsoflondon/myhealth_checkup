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

/**
 * Facts about the provider, not the test, such as laboratory accreditation.
 * The owner signed them off, so a new listing takes one only when every
 * active listing of the provider states the same value.
 */
export function sharedFacts(
  rows: ReadonlyArray<Record<string, unknown>>,
  columns: readonly string[],
): Record<string, boolean> {
  const facts: Record<string, boolean> = {};
  for (const column of columns) {
    const values = new Set(rows.map((row) => row[column]));
    const [only] = [...values];
    if (values.size === 1 && typeof only === "boolean") facts[column] = only;
  }
  return facts;
}

export const LAB_COLUMNS = [
  "lab_ukas_accredited",
  "lab_cqc_regulated",
  "lab_iso15189",
] as const;

/** The section key resolve_canonical_category() derives from a label. */
export function sectionKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
