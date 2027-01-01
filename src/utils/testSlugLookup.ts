import { publicCatalogueRead } from "@/services/public-catalogue-memo";
import { supabase } from "@/integrations/supabase/client";
import { isUuid } from "@/lib/is-uuid";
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
  measurement_type?: string | null;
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
  /** True on sale, false sold out, null when the provider states neither. */
  in_stock?: boolean | null;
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
  biomarkers_list, biomarker_count, measurement_type, image_url, gallery_image_urls, is_addon, 
  original_price, discount_percentage, symptoms, conditions, who_should_test,
  sample_type, collection_method, home_kit_available,
  clinic_visit_available, turnaround_days_text,
  turnaround_raw, clinical_review_type, clinical_review_fee, gp_review_included, in_stock,
  what_is_tested, preparation_notes, test_limitations
`;

/**
 * No reference holds a quote, a backslash or a control character. The database
 * refuses the whole read for one of them, and a made-up address then answered
 * 200 with "could not be loaded" instead of 404.
 */
// eslint-disable-next-line no-control-regex
const UNREADABLE = /["\\\u0000-\u001f]/;

/** All the name match reads. A match then reads its one row whole. */
const NAME_FIELDS = "id, test_name, provider_test_id, earlier_slugs";

interface SlugMatchRow {
  test_name: string;
  provider_test_id?: string | null;
  /** Address forms of names the test had before (kept by the database). */
  earlier_slugs?: string[] | null;
}

/** Words many references hold. An address made of these alone names no test. */
const COMMON_WORDS = new Set(
  "blood test tests kit home clinic health check profile panel".split(" "),
);
const MIN_PARTIAL_LENGTH = 3;

/**
 * The test whose provider_test_id holds the address, or is held by it, as whole
 * words: "iron" is in "clinilabs-iron", never in "environment". Two letters, or
 * common words alone, match nothing. When several references fit, the shortest
 * is taken only if every other one is a longer form of it. Otherwise the
 * address could mean any of them, and none is shown: "a" or "clinilabs" once
 * opened whichever test had the shortest reference.
 */
function matchByPartOfReference<T extends SlugMatchRow>(
  testId: string,
  rows: readonly T[],
): T | null {
  const names = (part: string) =>
    part.length >= MIN_PARTIAL_LENGTH &&
    part.split("-").some((word) => word && !COMMON_WORDS.has(word));
  const holds = (whole: string, part: string) =>
    names(part) && `-${whole}-`.includes(`-${part}-`);
  const address = testId.toLowerCase();
  const [first, ...others] = rows
    .flatMap((row) => {
      const reference = row.provider_test_id?.trim().toLowerCase();
      return reference &&
        (holds(reference, address) || holds(address, reference))
        ? [{ row, reference }]
        : [];
    })
    .sort(
      (a, b) =>
        a.reference.length - b.reference.length ||
        a.reference.localeCompare(b.reference),
    );
  if (!first) return null;
  return others.every((other) => holds(other.reference, first.reference))
    ? first.row
    : null;
}

/**
 * Pure slug matching over an already-fetched row list. Order matters:
 * exact name slug first, then name variations, then a name the test had before
 * its provider renamed it, and only then a guarded partial match on
 * provider_test_id (matchByPartOfReference). Returns null when nothing matches
 * so the caller shows the 404 instead of an arbitrary test.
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

  return matchByPartOfReference(testId, rows);
}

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

const throwIfFailed = (error: { message?: string } | null): void => {
  if (error) throw new TestLookupError(error.message || "Test lookup failed");
};

const listedTests = (providerId: string, columns: string) =>
  supabase
    .from("provider_tests")
    .select(columns)
    .eq("provider_id", providerId)
    .eq("is_active", true);

async function readTestById(
  providerId: string,
  id: string,
): Promise<TestData | null> {
  const { data, error } = await listedTests(providerId, SELECT_FIELDS)
    .eq("id", id)
    .maybeSingle();
  throwIfFailed(error);
  return data ? parseTestData(data as unknown as RawTestData) : null;
}

/**
 * Returns the test, or null only when every query ran and none matched.
 * Throws TestLookupError when any query failed.
 *
 * At most two reads for an id nobody lists and three for a name: the id, the
 * provider's own reference in every form the address could mean, then the
 * names. It used to take eight, the last with every column of every test.
 */
async function findRawTestByIdOrSlug(
  providerId: string,
  testId: string,
): Promise<TestData | null> {
  // An address with no letter or number names nothing.
  if (!/[a-z0-9]/i.test(testId)) return null;

  // Internal links carry the row's UUID, so try that first: asking for it as
  // a provider_test_id only costs a failed round trip.
  const byId = isUuid(testId);
  if (byId) {
    const test = await readTestById(providerId, testId);
    if (test) return test;
  }

  // The address as written wins over its variations, in their order.
  const references = byId
    ? [testId]
    : [...new Set([testId, ...generateSlugVariations(testId)])].filter(
        (reference) => reference && !UNREADABLE.test(reference),
      );
  let matches: RawTestData[] = [];
  if (references.length > 0) {
    const { data, error } = await listedTests(providerId, SELECT_FIELDS).in(
      "provider_test_id",
      references,
    );
    throwIfFailed(error);
    matches = (data ?? []) as unknown as RawTestData[];
  }
  for (const reference of references) {
    const match = matches.find((row) => row.provider_test_id === reference);
    if (match) return parseTestData(match);
  }
  // An id is no test's name.
  if (byId) return null;

  // Fallback: match by slug generated from test_name
  const { data: names, error: namesError } = await listedTests(
    providerId,
    NAME_FIELDS,
  );
  throwIfFailed(namesError);
  const named = matchTestBySlug(
    testId,
    (names ?? []) as unknown as (SlugMatchRow & { id: string })[],
  );
  return named ? readTestById(providerId, named.id) : null;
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
  provider_test_id?: string | null;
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
