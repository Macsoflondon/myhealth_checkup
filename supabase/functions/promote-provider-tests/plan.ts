// Plans one promotion run: which master test each listed test belongs to, and
// what that changes. Pure, so a whole run can be tested. run.ts carries it out.
//
// Until 29/12/2026 the job skipped every listed test whose provider gives no
// reference of its own (313 of 739) and still answered "success". A mapping is
// now keyed on the listing's row id, which never changes, and the plan names
// each test it leaves out.

import {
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

export interface StoredMapping extends MappingRef {
  id: string;
  provider_test_name: string | null;
  current_price: number | null;
  provider_url: string | null;
  sample_collection_method: string | null;
  turnaround_time_days: number | null;
  availability_status: string | null;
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
  /** Masters whose category no longer matches the page of their tests. */
  recategorised: { id: string; category: string }[];
  skipped: SkippedTest[];
}

export interface PromotionInput {
  /** Every listed test, whichever provider this run is for. */
  listings: readonly Listing[];
  /** Every active master. */
  masters: readonly MasterRow[];
  mappings: readonly StoredMapping[];
  /** Limits the run to one provider. */
  provider?: string;
  newId: () => string;
}

const listLength = (value: unknown): number | null =>
  Array.isArray(value) && value.length > 0 ? value.length : null;

function parseTurnaroundDays(text: string | null): number | null {
  const days = text?.match(/(\d+)/)?.[1];
  return days ? parseInt(days, 10) : null;
}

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
    turnaround_time_days: parseTurnaroundDays(listing.turnaround_days_text),
    availability_status: "available",
  };
}

const sameValue = (a: unknown, b: unknown): boolean =>
  a === b ||
  // PostgREST may return numeric columns as strings.
  (a != null && b != null && typeof a !== typeof b && Number(a) === Number(b));

export function planPromotion(input: PromotionInput): PromotionPlan {
  const { listings, provider, newId } = input;
  const plan: PromotionPlan = {
    processed: 0,
    newMasters: [],
    mappings: [],
    added: 0,
    changed: 0,
    unchanged: 0,
    retired: [],
    recategorised: [],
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
  const masters: MasterRow[] = input.masters.map((master) => ({
    ...master,
    category: current.get(master.id) ?? master.category,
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

  for (const [providerId, tests] of listed) {
    if (provider && providerId !== provider) continue;
    const mappings: (MappingRef & Partial<StoredMapping>)[] =
      stored.get(providerId) ?? [];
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

      const count = test.biomarker_count ?? listLength(test.biomarkers_list);
      let masterId = pickMaster(
        {
          test_name: test.test_name,
          canonical_category: test.canonical_category,
          biomarker_count: count,
        },
        masters,
        mappedMasterIds(test, mappings),
        takenMasterIds(test, mappings, tests),
      );
      if (!masterId) {
        masterId = newId();
        plan.newMasters.push({
          id: masterId,
          test_name: test.test_name,
          category: test.canonical_category,
          description: test.description || `${test.test_name} from provider.`,
          biomarkers: Array.isArray(test.biomarkers_list)
            ? test.biomarkers_list
            : [],
          sample_type: test.sample_type,
          typical_turnaround_days: parseTurnaroundDays(
            test.turnaround_days_text,
          ),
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
    const live = new Set(tests.flatMap((t) => [t.id, referenceOf(t)]));
    for (const mapping of mappings)
      if (
        mapping.id &&
        mapping.availability_status === "available" &&
        !live.has(mapping.provider_test_uuid ?? "") &&
        !live.has(mapping.provider_test_id ?? "")
      )
        plan.retired.push(mapping.id);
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
  }
  return plan;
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
