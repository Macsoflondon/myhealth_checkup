// Which tests_master row a provider listing belongs to. Pure, so Deno tests
// and Vitest can load it.
//
// Two faults shaped these rules.
// August 2026: the job compared a listing with 50 unordered masters of its
// category, missed the real one and inserted a copy on every run.
// 16/12/2026: a loose fuzzy match (Dice 0.7) put "Blood Test for Male
// CrossFitters" on the master just created from the female listing, and
// because a master holds one mapping per provider, the male listing
// overwrote the female one: a master named from one listing, mapped to
// another. "HDL Cholesterol Blood Test" joined "Cholesterol Blood Test" the
// same way.
//
// The order now, against every ACTIVE master:
//   0. the master an admin chose for this listing in the Test mapper, while
//      no other active listing of its provider holds it;
//   1. the master this listing is already mapped to (unless their names
//      carry opposite gender words);
//   2. the oldest master with exactly the same name, in any category;
//   3. the oldest master of the listing's category whose name has the same
//      words (order, punctuation and filler such as "blood test" ignored);
//   4. none: the caller creates one, named from and mapped to this listing.
// Steps 2 and 3 never pick a master whose mapping for this provider belongs
// to another active listing, never pair a single-analyte test with a panel,
// and never cross gender words. When unsure the answer is a separate master.

export interface MasterRow {
  id: string;
  test_name: string;
  category: string;
  created_at: string;
  /** Biomarkers stored on the master; null or 0 when unknown. */
  biomarker_count?: number | null;
}

export interface ListingRef {
  id: string;
  provider_id: string;
  provider_test_id: string | null;
}

export interface MappingRef {
  provider_id: string;
  test_master_id: string;
  provider_test_uuid: string | null;
  provider_test_id: string | null;
  /** The listing an admin put on this master by hand (admin_set_test_master). */
  confirmed_test_id?: string | null;
}

const normalised = new Map<string, string>();

/** A run compares each new listing with every master, so names are worked out once. */
export function normaliseName(name: string): string {
  const known = normalised.get(name);
  if (known !== undefined) return known;
  if (normalised.size > 5000) normalised.clear();
  const value = normalise(name);
  normalised.set(name, value);
  return value;
}

function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*\|.*$/g, "")
    .replace(/[\u2018\u2019']s\b/g, "s")
    .replace(
      /\b(blood\s*tests?|home\s*test\s*kit|home\s*kit|test\s*kit)\b/g,
      " ",
    )
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FILLER = new Set(["a", "an", "and", "for", "of", "the", "test", "tests"]);

/** The name's words, filler dropped, order ignored. Empty when none remain. */
export function wordKey(name: string): string {
  return [...new Set(normaliseName(name).split(" "))]
    .filter((w) => w && !FILLER.has(w))
    .sort()
    .join(" ");
}

const MALE = /\b(male|males|men|mens|man|his|him)\b/;
const FEMALE = /\b(female|females|women|womens|woman|her|hers)\b/;

/** True when one name is for men and the other for women. */
export function oppositeGender(a: string, b: string): boolean {
  const side = (name: string): "m" | "f" | null => {
    const n = normaliseName(name);
    const m = MALE.test(n);
    const f = FEMALE.test(n);
    return m === f ? null : m ? "m" : "f";
  };
  const x = side(a);
  const y = side(b);
  return x !== null && y !== null && x !== y;
}

/** True when one is a single-analyte test and the other a panel. */
export function singleVersusPanel(
  a: number | null | undefined,
  b: number | null | undefined,
): boolean {
  if (!a || !b || a < 1 || b < 1) return false;
  return (a === 1) !== (b === 1);
}

const sameListing = (m: MappingRef, l: ListingRef): boolean =>
  m.provider_id === l.provider_id &&
  (m.provider_test_uuid
    ? m.provider_test_uuid === l.id
    : !!m.provider_test_id && m.provider_test_id === l.provider_test_id);

/** Masters this listing is already mapped to. */
export function mappedMasterIds(
  listing: ListingRef,
  mappings: readonly MappingRef[],
): string[] {
  return mappings
    .filter(
      (m) =>
        m.provider_id === listing.provider_id &&
        (m.provider_test_uuid === listing.id ||
          (!!m.provider_test_id &&
            m.provider_test_id === listing.provider_test_id)),
    )
    .map((m) => m.test_master_id);
}

/** The master an admin chose for this listing. Null when nobody chose one. */
export const confirmedMasterId = (
  listing: ListingRef,
  mappings: readonly MappingRef[],
): string | null =>
  mappings.find((m) => m.confirmed_test_id === listing.id)?.test_master_id ??
  null;

/**
 * Masters whose mapping for this provider belongs to another listing that is
 * still active. Writing this listing there would overwrite that mapping.
 */
export function takenMasterIds(
  listing: ListingRef,
  mappings: readonly MappingRef[],
  activeListings: readonly ListingRef[],
): string[] {
  return mappings
    .filter(
      (m) =>
        m.provider_id === listing.provider_id &&
        !sameListing(m, listing) &&
        !(
          !!m.provider_test_id &&
          m.provider_test_id === listing.provider_test_id
        ) &&
        activeListings.some((a) => a.id !== listing.id && sameListing(m, a)),
    )
    .map((m) => m.test_master_id);
}

const exactKey = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ");

const oldestFirst = (a: MasterRow, b: MasterRow): number =>
  a.created_at < b.created_at
    ? -1
    : a.created_at > b.created_at
      ? 1
      : a.id < b.id
        ? -1
        : 1;

/**
 * The master a listing maps to, or null when one must be created.
 * `masters` holds every ACTIVE master; `mapped` the masters this listing is
 * already mapped to (inactive ones are ignored); `taken` the masters another
 * active listing of the same provider holds; `confirmed` the master an admin
 * chose, which comes before an older mapping.
 */
export function pickMaster(
  listing: {
    test_name: string;
    canonical_category: string;
    biomarker_count?: number | null;
  },
  masters: readonly MasterRow[],
  mapped: readonly string[] = [],
  taken: readonly string[] = [],
  confirmed: string | null = null,
): string | null {
  if (
    confirmed &&
    !taken.includes(confirmed) &&
    masters.some((m) => m.id === confirmed)
  )
    return confirmed;
  const kept = masters
    .filter(
      (m) =>
        mapped.includes(m.id) &&
        !oppositeGender(listing.test_name, m.test_name),
    )
    .sort(oldestFirst);
  if (kept[0]) return kept[0].id;
  const open = masters.filter(
    (m) =>
      !taken.includes(m.id) &&
      !oppositeGender(listing.test_name, m.test_name) &&
      !singleVersusPanel(listing.biomarker_count, m.biomarker_count),
  );
  const key = exactKey(listing.test_name);
  const exact = open
    .filter((m) => exactKey(m.test_name) === key)
    .sort(oldestFirst);
  if (exact[0]) return exact[0].id;
  const words = wordKey(listing.test_name);
  if (!words) return null;
  const same = open
    .filter(
      (m) =>
        m.category === listing.canonical_category &&
        wordKey(m.test_name) === words,
    )
    .sort(oldestFirst);
  return same[0] ? same[0].id : null;
}
