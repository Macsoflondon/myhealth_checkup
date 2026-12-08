import { useQuery } from "@tanstack/react-query";
import type { CollectionFeeType } from "@/lib/comparisonFormat";
import { mergeActiveRows, toViewPricing } from "@/lib/viewPricing";
import { homepageShowcaseQueryOptions } from "@/services/homepage-test-showcase";
import { useTestDetailsByIds } from "./useTestDetailsByIds";
import { selectHomepageTestSections } from "@/lib/homepage-provider-selection";

export interface HeroPopularTest {
  id: string;
  testName: string;
  providerId: string;
  /** Price fields from unified_provider_tests (single source of truth). */
  price: number | null;
  totalExpectedCost: number | null;
  collectionFeeType: CollectionFeeType | null;
  collectionFeeAmount: number | null;
  collectionFeeNote: string | null;
  biomarkerCount: number | null;
  url: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  urlVerified: boolean | null;
  canonicalCategory: string | null;
  clinicalReviewType: string | null;
  biomarkersList: string[];
  turnaroundDaysText: string | null;
  description: string | null;
  sampleType: string | null;
  collectionMethod: string | null;
  collectionOptions: unknown;
  measurementType: string | null;
  whoShouldTest: string | null;
  homeKitAvailable: boolean | null;
  clinicVisitAvailable: boolean | null;
  isAddon: boolean | null;
  imageUrl: string | null;
  /** True when imageUrl is an on-brand generic stock photo, not a provider product photo. */
  imageIsStock: boolean | null;
}

function parseBiomarkersList(raw: unknown): string[] {
  try {
    if (!raw || (typeof raw === "string" && raw.trim() === "")) {
      return [];
    }

    if (Array.isArray(raw)) {
      const parsed = raw
        .map((x) => (typeof x === "string" ? x.trim() : ""))
        .filter(Boolean);
      return parsed;
    }

    if (typeof raw === "string") {
      let arr: unknown[];
      try {
        arr = JSON.parse(raw);
      } catch {
        arr = raw.split(",").map((s) => s.trim());
      }
      if (Array.isArray(arr)) {
        const parsed = arr
          .map((x) => (typeof x === "string" ? x.trim() : ""))
          .filter(Boolean);
        return parsed;
      }
    }

    return [];
  } catch (e) {
    console.error(
      "[useHeroPopularTests] parseBiomarkersList error:",
      e,
      "raw value:",
      raw,
    );
    return [];
  }
}

export function useHeroPopularTests() {
  const query = useQuery({
    ...homepageShowcaseQueryOptions,
    select: (tests): HeroPopularTest[] =>
      mapHeroRows(
        selectHomepageTestSections(tests).weekly,
        new Map(tests.map((test) => [test.id, toViewPricing(test)])),
      ),
  });
  const details = useTestDetailsByIds(query.data?.map((test) => test.id) ?? []);
  return {
    ...query,
    data: query.data?.map((test) => {
      const detail = details[test.id];
      return detail
        ? {
            ...test,
            description: detail.description ?? test.description,
            biomarkersList: parseBiomarkersList(detail.biomarkersList),
            collectionOptions:
              detail.collectionOptions ?? test.collectionOptions,
          }
        : test;
    }),
  };
}

/**
 * Map provider_tests metadata rows to hero cards, taking every price field
 * from the view. Rows the view doesn't list (inactive) are dropped.
 */
export function mapHeroRows(
  rows: ReadonlyArray<Record<string, unknown> & { id: unknown }>,
  pricing: Map<string, import("@/lib/viewPricing").ViewPricing>,
): HeroPopularTest[] {
  return mergeActiveRows(rows, pricing).map((row) => ({
    id: String(row.id ?? ""),
    testName: String(row.test_name ?? "Unknown Test"),
    providerId: String(row.provider_id ?? ""),
    price: row.price,
    totalExpectedCost: row.total_expected_cost,
    collectionFeeType: row.collection_fee_type,
    collectionFeeAmount: row.collection_fee_amount,
    collectionFeeNote: row.collection_fee_note,
    biomarkerCount:
      typeof row.biomarker_count === "number" ? row.biomarker_count : null,
    url: typeof row.url === "string" ? row.url : null,
    urlVerified:
      typeof row.url_verified === "boolean" ? row.url_verified : null,
    canonicalCategory:
      typeof row.canonical_category === "string"
        ? row.canonical_category
        : null,
    clinicalReviewType:
      typeof row.clinical_review_type === "string"
        ? row.clinical_review_type
        : null,
    biomarkersList: parseBiomarkersList(row.biomarkers_list),
    turnaroundDaysText:
      typeof row.turnaround_days_text === "string"
        ? row.turnaround_days_text
        : null,
    imageUrl: typeof row.image_url === "string" ? row.image_url : null,
    imageIsStock:
      typeof row.image_is_stock === "boolean" ? row.image_is_stock : null,
    description: typeof row.description === "string" ? row.description : null,
    sampleType: typeof row.sample_type === "string" ? row.sample_type : null,
    collectionMethod:
      typeof row.collection_method === "string" ? row.collection_method : null,
    collectionOptions: row.collection_options ?? null,
    measurementType:
      typeof row.measurement_type === "string" ? row.measurement_type : null,
    whoShouldTest:
      typeof row.who_should_test === "string" ? row.who_should_test : null,
    homeKitAvailable:
      typeof row.home_kit_available === "boolean"
        ? row.home_kit_available
        : null,
    clinicVisitAvailable:
      typeof row.clinic_visit_available === "boolean"
        ? row.clinic_visit_available
        : null,
    isAddon: typeof row.is_addon === "boolean" ? row.is_addon : null,
  }));
}
