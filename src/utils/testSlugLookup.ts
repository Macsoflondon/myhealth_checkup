import { publicCatalogueRead } from "@/services/public-catalogue-memo";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchViewPricing,
  mergeViewPricing,
  type ViewPricingFields,
} from "@/lib/viewPricing";

interface TestData {
  id: string;
  test_name: string;
  category: string;
  canonical_category?: string | null;
  category_ids?: string[] | null;
  description: string;
  url: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  price: number | null;
  provider_test_id?: string;
  biomarkers_list?: string[] | null;
  biomarker_count?: number | null;
  image_url?: string | null;
  gallery_image_urls?: string[] | null;
  is_addon?: boolean;
  original_price?: number | null;
  discount_percentage?: number | null;
  symptoms?: string[] | null;
  conditions?: string[] | null;
  who_should_test?: string | null;
  sample_type?: string | null;
  collection_method?: string | null;
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  turnaround_days_text?: string | null;
  turnaround_raw?: string | null;
  clinical_review_type?: string | null;
  clinical_review_fee?: number | null;
  gp_review_included?: boolean | null;
}

/** A test with every price field from unified_provider_tests. */
export type PricedTestData = TestData & ViewPricingFields;

/**
 * Generates a URL-friendly slug from a test name
 */
function generateTestSlug(testName: string): string {
  return testName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Generates possible slug variations for lookup
 */
function generateSlugVariations(slug: string): string[] {
  const base = slug.toLowerCase().replace(/(^-|-$)/g, "");
  return [
    base,
    `${base}-blood-test`,
    `${base}-test`,
    base.replace(/-blood-test$/, ""),
    base.replace(/-test$/, ""),
  ];
}

const SELECT_FIELDS = `
  id, test_name, category, canonical_category, category_ids, description, url, url_verified, price, provider_test_id,
  biomarkers_list, biomarker_count, image_url, gallery_image_urls, is_addon, 
  original_price, discount_percentage, symptoms, conditions, who_should_test,
  sample_type, collection_method, home_kit_available,
  clinic_visit_available, turnaround_days_text,
  turnaround_raw, clinical_review_type, clinical_review_fee, gp_review_included,
  what_is_tested, preparation_notes, test_limitations
`;

interface SlugMatchRow {
  test_name: string;
  provider_test_id?: string | null;
  /** Address forms of names the test had before (kept by the database). */
  earlier_slugs?: string[] | null;
}

/**
 * Pure slug matching over an already-fetched row list. Order matters:
 * exact name slug first, then name variations, then a name the test had before
 * its provider renamed it, and only then a guarded partial match on
 * provider_test_id. Rows with a null/blank provider_test_id
 * are skipped (testId.includes("") would otherwise match every one of them),
 * and partial matches prefer the shortest provider_test_id so the result is
 * deterministic rather than array-order dependent. Returns null when nothing
 * matches so the caller shows the 404 instead of an arbitrary test.
 */
export function matchTestBySlug<T extends SlugMatchRow>(
  testId: string,
  rows: readonly T[],
): T | null {
  const slugMatch = rows.find((t) => generateTestSlug(t.test_name) === testId);
  if (slugMatch) return slugMatch;

  const variations = generateSlugVariations(testId);
  for (const variation of variations) {
    const nameMatch = rows.find(
      (t) => generateTestSlug(t.test_name) === variation,
    );
    if (nameMatch) return nameMatch;
  }

  const earlierMatch = rows.find((t) =>
    t.earlier_slugs?.includes(variations[0]),
  );
  if (earlierMatch) return earlierMatch;

  const partialCandidates = rows
    .filter((t) => {
      const pid = t.provider_test_id?.trim();
      if (!pid) return false;
      return pid.includes(testId) || testId.includes(pid);
    })
    .sort((a, b) => {
      const pa = a.provider_test_id!.trim();
      const pb = b.provider_test_id!.trim();
      return pa.length - pb.length || pa.localeCompare(pb);
    });

  return partialCandidates[0] ?? null;
}

/**
 * Finds a test by provider_test_id, UUID id, or slug generated from test_name
 */
/**
 * A lookup that could not run (network, timeout, database error), as opposed
 * to one that ran and found nothing. Callers must not treat it as a miss:
 * the route would answer 404 for a real test during an outage.
 */
class TestLookupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestLookupError";
  }
}

/** PostgREST's "no rows" (or "more than one row") answer to single(). */
const NO_SINGLE_ROW = "PGRST116";

const throwIfFailed = (
  error: { code?: string; message?: string } | null,
): void => {
  if (error && error.code !== NO_SINGLE_ROW) {
    throw new TestLookupError(error.message || "Test lookup failed");
  }
};

/**
 * Returns the test, or null only when every query ran and none matched.
 * Throws TestLookupError when any query failed.
 */
async function findRawTestByIdOrSlug(
  providerId: string,
  testId: string,
): Promise<TestData | null> {
  // Internal links carry the row's UUID, so try that first: asking for it as
  // a provider_test_id only costs a failed round trip.
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(testId)) {
    const { data: uuidMatch, error: uuidError } = await supabase
      .from("provider_tests")
      .select(SELECT_FIELDS)
      .eq("provider_id", providerId)
      .eq("id", testId)
      .eq("is_active", true)
      .maybeSingle();
    throwIfFailed(uuidError);

    if (uuidMatch) {
      return parseTestData(uuidMatch);
    }
  }

  // Exact match on provider_test_id
  const { data: exactMatch, error: exactError } = await supabase
    .from("provider_tests")
    .select(SELECT_FIELDS)
    .eq("provider_id", providerId)
    .eq("provider_test_id", testId)
    .eq("is_active", true)
    .maybeSingle();
  throwIfFailed(exactError);

  if (exactMatch) {
    return parseTestData(exactMatch);
  }

  // Generate slug variations to try
  const variations = generateSlugVariations(testId);

  // Try each variation against provider_test_id
  for (const variation of variations) {
    const { data: variationMatch, error: variationError } = await supabase
      .from("provider_tests")
      .select(SELECT_FIELDS)
      .eq("provider_id", providerId)
      .eq("provider_test_id", variation)
      .eq("is_active", true)
      .single();
    throwIfFailed(variationError);

    if (variationMatch) {
      return parseTestData(variationMatch);
    }
  }

  // Fallback: match by slug generated from test_name
  const { data: allTests, error: allError } = await supabase
    .from("provider_tests")
    .select(`${SELECT_FIELDS}, earlier_slugs`)
    .eq("provider_id", providerId)
    .eq("is_active", true);
  throwIfFailed(allError);

  if (allTests) {
    const match = matchTestBySlug(testId, allTests);
    if (match) {
      return parseTestData(match);
    }
  }

  return null;
}

/**
 * Finds a test by provider_test_id, UUID id, or slug, with every price field
 * taken from unified_provider_tests. A test missing from the view keeps its
 * bare price and shows no fee or total.
 */
export async function findTestByIdOrSlug(
  ...args: Parameters<typeof findRawTestByIdOrSlug>
): Promise<PricedTestData | null> {
  return publicCatalogueRead(
    JSON.stringify(["test-detail", ...args]),
    async () => {
      const test = await findRawTestByIdOrSlug(...args);
      if (!test) return null;
      const pricing = await fetchViewPricing([test.id]);
      return mergeViewPricing(test, pricing.get(test.id));
    },
  );
}

interface RawTestData {
  test_name?: string;
  provider_id?: string;
  biomarkers_list?: unknown;
  conditions?: unknown;
  symptoms?: unknown;
  is_addon?: boolean | null;
  [key: string]: unknown;
}

function parseTestData(data: RawTestData): TestData {
  // The listed row only: a test with no list shows no list. A hand-typed
  // Goodbody list used to fill the gap, for any provider, because the query
  // never selected provider_id and the check defaulted to Goodbody.
  const biomarkers = Array.isArray(data.biomarkers_list)
    ? data.biomarkers_list
    : null;

  const symptoms = data.symptoms
    ? Array.isArray(data.symptoms)
      ? data.symptoms
      : null
    : null;

  const conditions = data.conditions
    ? Array.isArray(data.conditions)
      ? data.conditions
      : null
    : null;

  return {
    ...data,
    biomarkers_list: biomarkers,
    symptoms,
    conditions,
    is_addon: data.is_addon || false,
  } as unknown as TestData;
}
