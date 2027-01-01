// Plans one promotion run: which master test each listed test belongs to, and
// what that changes. Pure, so a whole run can be tested. run.ts carries it out.
//
// Until 29/12/2026 the job skipped every listed test whose provider gives no
// reference of its own (313 of 739) and still answered "success". A mapping is
// now keyed on the listing's row id, which never changes, and the plan names
// each test it leaves out.
//
// A listed test keeps one available mapping: the one this run writes. Until
// 29/12/2026 an older mapping of the same test stayed available for as long as
// the test was listed, so 12 tests held two or three, on different masters.

import { parseTurnaround } from "../_shared/scrape/parseTurnaround.ts";
import { storedMarkers } from "../_shared/scrape/review-items.ts";
import {
  confirmedMasterId,
  mappedMasterIds,
  normaliseName,
  pickMaster,
  takenMasterIds,
  type ListingRef,
  type MappingRef,
  type MasterRow,
} from "./match.ts";

export interface Listing extends ListingRef {
  test_name: string;
  description: string | null;
  price: number | null;
  base_price: number | null;
  url: string | null;
  canonical_category: string | null;
  biomarker_count: number | null;
  biomarkers_list: unknown;
  sample_type: string | null;
  turnaround_days_text: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
}

/** The columns this job writes on a mapping. Everything else on it is left alone. */
export interface MappingWrite {
  provider_id: string;
  test_master_id: string;
  provider_test_id: string;
  provider_test_uuid: string;
  provider_test_name: string;
  current_price: number | null;
  provider_url: string | null;
  sample_collection_method: string;
  turnaround_time_days: number | null;
  availability_status: "available";
}

/**
 * Collection and review details a person recorded on a mapping. This job never
 * sets them. The public listing reads them when the test has none of its own.
 */
export const DETAIL_COLUMNS = [
  "sample_type",
  "collection_method",
  "collection_fee_type",
  "collection_fee_amount",
  "clinical_review_type",
  "clinical_review_fee",
  "clinical_review_professional",
  "policy_source_url",
  "collection_fee_verification",
  "clinical_review_verification",
] as const;

export type MappingDetails = Record<
  (typeof DETAIL_COLUMNS)[number],
  string | number | null
>;

export interface StoredMapping extends MappingRef, Partial<MappingDetails> {
  id: string;
  provider_test_name: string | null;
  current_price: number | null;
  provider_url: string | null;
  sample_collection_method: string | null;
  turnaround_time_days: number | null;
  availability_status: string | null;
}

/** An available mapping of a listed test that this run mapped to another master. */
export interface ReplacedMapping {
  id: string;
  /** The mapping this run wrote for the same listed test. */
  by: Pick<MappingWrite, "provider_id" | "test_master_id">;
  /**
   * Set when the public listing reads its details from this mapping: they move
   * to the mapping that stays, so the listing shows what it showed before.
   */
  details: MappingDetails | null;
}

export interface NewMaster {
  id: string;
  test_name: string;
  category: string;
  description: string;
  biomarkers: unknown[];
  sample_type: string | null;
  typical_turnaround_days: number | null;
  is_active: true;
}

/** An active master and the list it holds now. */
export interface StoredMaster extends MasterRow {
  biomarkers?: unknown;
}

/** Tells when two labels name one marker: BiomarkerNames, from our library. */
export interface MarkerNames {
  key: (label: string) => string;
}

export interface SkippedTest {
  id: string;
  provider_id: string;
  test_name: string;
  reason: string;
}

export interface PromotionPlan {
  /** Listed tests this run looked at. */
  processed: number;
  newMasters: NewMaster[];
  /** One mapping per listed test that has a master. */
  mappings: MappingWrite[];
  added: number;
  changed: number;
  unchanged: number;
  /** Mappings still marked available whose test is no longer listed. */
  retired: string[];
  /** Retired too, once the mapping that takes their place is written. */
  replaced: ReplacedMapping[];
  /** Masters whose category no longer matches the page of their tests. */
  recategorised: { id: string; category: string }[];
  /** Masters whose list is not what their listed tests name now. */
  relisted: { id: string; biomarkers: string[] }[];
  skipped: SkippedTest[];
}

export interface PromotionInput {
  /** Every listed test, whichever provider this run is for. */
  listings: readonly Listing[];
  /** Every active master. */
  masters: readonly StoredMaster[];
  mappings: readonly StoredMapping[];
  /** Null when the library could not be read: no list is then refreshed. */
  names: MarkerNames | null;
  /** Limits the run to one provider. */
  provider?: string;
  newId: () => string;
}

const listLength = (value: unknown): number | null =>
  Array.isArray(value) && value.length > 0 ? value.length : null;

/**
 * Days until the result, as the syncs count them: the later end of a range,
 * hours and weeks turned into days. "24-48 hours" used to be 24 days here.
 */
const turnaroundDays = (text: string | null): number | null =>
  parseTurnaround(text).days;

/** The provider's own reference, or the listing's row id when it gives none. */
export const referenceOf = (listing: ListingRef): string =>
  listing.provider_test_id || listing.id;

export function mappingFor(listing: Listing, masterId: string): MappingWrite {
  return {
    provider_id: listing.provider_id,
    test_master_id: masterId,
    provider_test_id: referenceOf(listing),
    provider_test_uuid: listing.id,
    provider_test_name: listing.test_name,
    current_price: listing.price ?? listing.base_price,
    provider_url: listing.url,
    sample_collection_method: listing.clinic_visit_available
      ? listing.home_kit_available
        ? "Home Kit or Clinic"
        : "Clinic"
      : "Home Kit",
    turnaround_time_days: turnaroundDays(listing.turnaround_days_text),
    availability_status: "available",
  };
}

/**
 * The markers every one of these tests names, in the first test's words. A test
 * that names none leaves the list empty: what it holds is not known.
 */
export function sharedMarkers(
  tests: readonly Listing[],
  names: MarkerNames,
): string[] {
  const [first, ...others] = [...tests]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((test) => storedMarkers(test.biomarkers_list));
  const held = others.map((list) => new Set(list.map((l) => names.key(l))));
  return (first ?? []).filter((label) =>
    held.every((keys) => keys.has(names.key(label))),
  );
}

const markerCount = (test: Listing): number | null =>
  test.biomarker_count ?? listLength(test.biomarkers_list);

const sameValue = (a: unknown, b: unknown): boolean =>
  a === b ||
  // PostgREST may return numeric columns as strings.
  (a != null && b != null && typeof a !== typeof b && Number(a) === Number(b));

export function planPromotion(input: PromotionInput): PromotionPlan {
  const { listings, provider, newId, names } = input;
  const plan: PromotionPlan = {
    processed: 0,
    newMasters: [],
    mappings: [],
    added: 0,
    changed: 0,
    unchanged: 0,
    retired: [],
    replaced: [],
    recategorised: [],
    relisted: [],
    skipped: [],
  };
  // A master follows the page of its tests before anything is matched, so a
  // category corrected since the last run cannot hide it from its own words.
  const pageOf = new Map(listings.map((t) => [t.id, t.canonical_category]));
  const idOf = new Map(
    listings.flatMap((t) =>
      t.provider_test_id
        ? [[`${t.provider_id}/${t.provider_test_id}`, t.id] as const]
        : [],
    ),
  );
  const current = singlePages(
    input.mappings.map((m) => ({
      master: m.test_master_id,
      page: pageOf.get(
        m.provider_test_uuid ??
          idOf.get(`${m.provider_id}/${m.provider_test_id}`) ??
          "",
      ),
    })),
  );
  const testOf = new Map(listings.map((t) => [t.id, t]));
  const listingOf = (m: StoredMapping): Listing | undefined =>
    testOf.get(
      m.provider_test_uuid ??
        idOf.get(`${m.provider_id}/${m.provider_test_id}`) ??
        "",
    );
  // A master's list holds what all its tests share, which can be one marker of
  // two panels. So its largest test says whether it is a panel.
  const largest = new Map<string, number>();
  for (const m of input.mappings) {
    const test = m.availability_status === "available" && listingOf(m);
    const count = test ? markerCount(test) : null;
    if (count)
      largest.set(
        m.test_master_id,
        Math.max(count, largest.get(m.test_master_id) ?? 0),
      );
  }
  const masters: MasterRow[] = input.masters.map((master) => ({
    ...master,
    category: current.get(master.id) ?? master.category,
    biomarker_count: largest.get(master.id) ?? master.biomarker_count,
  }));
  const byProvider = <T extends { provider_id: string }>(
    rows: readonly T[],
  ) => {
    const groups = new Map<string, T[]>();
    for (const row of rows)
      groups.set(row.provider_id, [
        ...(groups.get(row.provider_id) ?? []),
        row,
      ]);
    return groups;
  };
  const listed = byProvider(listings);
  const stored = byProvider(input.mappings.map((m) => ({ ...m })));

  // Every provider with a listed test or a mapping. One whose last listed test
  // went has mappings only, and they are retired below. A catalogue with no
  // listed test at all is a fault, never a reason to retire every mapping.
  const providers =
    listings.length === 0 ? [] : new Set([...listed.keys(), ...stored.keys()]);
  for (const providerId of providers) {
    if (provider && providerId !== provider) continue;
    const tests = listed.get(providerId) ?? [];
    const mappings: (MappingRef & Partial<StoredMapping>)[] =
      stored.get(providerId) ?? [];
    const written: MappingWrite[] = [];
    for (const test of tests) {
      plan.processed++;
      const skip = (reason: string) =>
        plan.skipped.push({
          id: test.id,
          provider_id: test.provider_id,
          test_name: test.test_name,
          reason,
        });
      if (!test.canonical_category) {
        skip("It has no category page yet.");
        continue;
      }
      if (!normaliseName(test.test_name)) {
        skip("Its name has no words to match on.");
        continue;
      }

      const count = markerCount(test);
      let masterId = pickMaster(
        {
          test_name: test.test_name,
          canonical_category: test.canonical_category,
          biomarker_count: count,
        },
        masters,
        mappedMasterIds(test, mappings),
        takenMasterIds(test, mappings, tests),
        confirmedMasterId(test, mappings),
      );
      if (!masterId) {
        masterId = newId();
        plan.newMasters.push({
          id: masterId,
          test_name: test.test_name,
          category: test.canonical_category,
          // The provider's own words, or none.
          description: test.description ?? "",
          biomarkers: Array.isArray(test.biomarkers_list)
            ? test.biomarkers_list
            : [],
          sample_type: test.sample_type,
          typical_turnaround_days: turnaroundDays(test.turnaround_days_text),
          is_active: true,
        });
        // Later tests in this run can match it. It is the newest master.
        masters.push({
          id: masterId,
          test_name: test.test_name,
          category: test.canonical_category,
          created_at: "9999",
          biomarker_count: count,
        });
      }

      const write = mappingFor(test, masterId);
      plan.mappings.push(write);
      written.push(write);
      const held = mappings.find((m) => m.test_master_id === masterId);
      if (!held) {
        plan.added++;
        // Later tests of this provider must see this master as held.
        mappings.push({ ...write });
      } else {
        const same = (Object.keys(write) as (keyof MappingWrite)[]).every((k) =>
          sameValue(held[k], write[k]),
        );
        if (same) plan.unchanged++;
        else plan.changed++;
        Object.assign(held, write);
      }
    }

    // A mapping is live while a listed test has its row id or its reference.
    // The row id decides when both are there.
    const ids = new Set(tests.map((t) => t.id));
    const live = new Set(tests.flatMap((t) => [t.id, referenceOf(t)]));
    const kept = new Map(written.map((w) => [w.test_master_id, w]));
    const byId = new Map(written.map((w) => [w.provider_test_uuid, w]));
    const byReference = new Map(written.map((w) => [w.provider_test_id, w]));
    for (const mapping of mappings) {
      if (
        !mapping.id ||
        mapping.availability_status !== "available" ||
        kept.has(mapping.test_master_id)
      )
        continue;
      const rowId = mapping.provider_test_uuid ?? "";
      // The mapping this run wrote for the listed test this one points at. A
      // test the run left out has none, and keeps the mappings it has.
      const own = ids.has(rowId)
        ? byId.get(rowId)
        : byReference.get(mapping.provider_test_id ?? "");
      if (own)
        plan.replaced.push({
          id: mapping.id,
          by: {
            provider_id: own.provider_id,
            test_master_id: own.test_master_id,
          },
          details: detailsToMove(
            mapping,
            mappings.find((m) => m.test_master_id === own.test_master_id),
            own.provider_test_uuid,
          ),
        });
      else if (!live.has(rowId) && !live.has(mapping.provider_test_id ?? ""))
        plan.retired.push(mapping.id);
    }
  }

  if (!provider) {
    const final = singlePages(
      plan.mappings.map((m) => ({
        master: m.test_master_id,
        page: pageOf.get(m.provider_test_uuid),
      })),
    );
    for (const { id, category } of input.masters) {
      const page = final.get(id);
      if (page && page !== category)
        plan.recategorised.push({ id, category: page });
    }
    if (names) relist(plan, input, names, testOf, listingOf);
  }
  return plan;
}

/**
 * Gives each master the list its listed tests share. A master with no listed
 * test keeps the list it has.
 */
function relist(
  plan: PromotionPlan,
  input: PromotionInput,
  names: MarkerNames,
  testOf: ReadonlyMap<string, Listing>,
  listingOf: (m: StoredMapping) => Listing | undefined,
): void {
  const tests = new Map<string, Map<string, Listing>>();
  const join = (master: string, test: Listing) =>
    tests.set(master, (tests.get(master) ?? new Map()).set(test.id, test));
  for (const m of plan.mappings)
    join(m.test_master_id, testOf.get(m.provider_test_uuid)!);
  // A test the run leaves out stays on the masters it has.
  const leftOut = new Set(plan.skipped.map((t) => t.id));
  for (const m of input.mappings) {
    const test = listingOf(m);
    if (test && leftOut.has(test.id) && m.availability_status === "available")
      join(m.test_master_id, test);
  }
  const listFor = (id: string) => {
    const own = tests.get(id);
    return own ? sharedMarkers([...own.values()], names) : null;
  };
  for (const master of plan.newMasters)
    master.biomarkers = listFor(master.id) ?? master.biomarkers;
  for (const { id, biomarkers } of input.masters) {
    const list = listFor(id);
    const held = Array.isArray(biomarkers) ? biomarkers : [];
    if (list && JSON.stringify(list) !== JSON.stringify(held))
      plan.relisted.push({ id, biomarkers: list });
  }
}

// The columns unified_provider_tests ranks a test's mappings by, after the row id.
const RANKED = [
  "sample_type",
  "collection_method",
  "collection_fee_type",
  "clinical_review_type",
] as const;

const hasDetails = (mapping: Partial<MappingDetails> | undefined): boolean =>
  RANKED.some((column) => mapping?.[column] != null);

/**
 * The details of a replaced mapping, when the public listing reads them from it:
 * both mappings carry the test's row id, and only the replaced one has details.
 * In every other case the listing already reads the mapping that stays.
 */
function detailsToMove(
  replaced: MappingRef & Partial<MappingDetails>,
  staying: Partial<MappingDetails> | undefined,
  rowId: string,
): MappingDetails | null {
  if (
    replaced.provider_test_uuid !== rowId ||
    !hasDetails(replaced) ||
    hasDetails(staying)
  )
    return null;
  const details = {} as MappingDetails;
  for (const column of DETAIL_COLUMNS)
    details[column] = replaced[column] ?? null;
  return details;
}

/** Masters whose listed tests all sit on one page, and that page. */
function singlePages(
  rows: readonly { master: string; page: string | null | undefined }[],
): Map<string, string> {
  const pages = new Map<string, Set<string>>();
  for (const { master, page } of rows)
    if (page) pages.set(master, (pages.get(master) ?? new Set()).add(page));
  return new Map(
    [...pages].flatMap(([master, set]) =>
      set.size === 1 ? [[master, [...set][0]!] as const] : [],
    ),
  );
}
