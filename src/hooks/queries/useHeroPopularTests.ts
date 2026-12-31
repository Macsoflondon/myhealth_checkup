import { useQuery } from "@tanstack/react-query";
import type { RouteOffer } from "@/lib/collection-routes";
import { homepageShowcaseQueryOptions } from "@/services/homepage-test-showcase";
import { useTestDetailsByIds } from "./useTestDetailsByIds";
import { selectHomepageTestSections } from "@/lib/homepage-provider-selection";

export interface HeroPopularTest {
  id: string;
  testName: string;
  providerId: string;
  /** The test alone. collectionRoutes holds the whole price of each route. */
  price: number | null;
  collectionRoutes: readonly RouteOffer[];
  biomarkerCount: number | null;
  countLabel: string | null;
  url: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  urlVerified: boolean | null;
  canonicalCategory: string | null;
  clinicalReviewType: string | null;
  biomarkersList: string[];
  turnaroundDaysText: string | null;
  /** Undefined until the details are read. */
  description: string | null | undefined;
  sampleType: string | null;
  collectionMethod: string | null;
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
      mapHeroRows(selectHomepageTestSections(tests).lead),
  });
  const details = useTestDetailsByIds(query.data?.map((test) => test.id) ?? []);
  return {
    ...query,
    data: query.data?.map((test) => {
      const detail = details[test.id];
      return detail
        ? {
            ...test,
            description: detail.description,
            biomarkersList: parseBiomarkersList(detail.biomarkersList),
          }
        : test;
    }),
  };
}

/** Map priced showcase rows to hero cards. */
export function mapHeroRows(
  rows: ReadonlyArray<
    Record<string, unknown> & {
      price: number | null;
      collection_routes: readonly RouteOffer[];
    }
  >,
): HeroPopularTest[] {
  // A row without an id or a name is not a test a visitor can open.
  return rows
    .filter((row) => row.id && row.test_name)
    .map((row) => ({
      id: String(row.id),
      testName: String(row.test_name),
      providerId: String(row.provider_id ?? ""),
      price: row.price,
      collectionRoutes: row.collection_routes,
      biomarkerCount:
        typeof row.biomarker_count === "number" ? row.biomarker_count : null,
      countLabel: typeof row.count_label === "string" ? row.count_label : null,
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
      description:
        typeof row.description === "string"
          ? row.description
          : "description" in row
            ? null
            : undefined,
      sampleType: typeof row.sample_type === "string" ? row.sample_type : null,
      collectionMethod:
        typeof row.collection_method === "string"
          ? row.collection_method
          : null,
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
