import { normaliseMedicalAcronyms } from "@/lib/medical-acronyms";
import { CompareTestData } from "@/types";
import { PROVIDER_LOGOS, PROVIDER_NAMES } from "@/constants/providers";
import {
  resolveTurnaround,
  turnaroundInDays,
  resolveCollection,
} from "@/lib/resolve-test-fields";
import type { SearchMatch } from "@/lib/search-match";
import { formatFeeAmount } from "@/lib/comparisonFormat";
import { routeSummary, type RouteOffer } from "@/lib/collection-routes";

/**
 * Minimal structural shape the transformer needs. Database rows expose these
 * columns as nullable, so nullability is normalised here at the boundary.
 */
export interface LiveTestRow {
  id: string;
  test_name: string;
  provider_id: string;
  category: string | null;
  /** The test alone; collection_routes holds the whole price of each route. */
  price: number | null;
  collection_routes: readonly RouteOffer[] | null;
  is_addon?: boolean | null;
  description?: string | null;
  is_active?: boolean | null;
  url: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  /** Authoritative stored biomarker total (provider_tests.biomarker_count). */
  biomarker_count?: number | null;
  count_label?: string | null;
  biomarkers_list?: unknown;
  /** Real scraped turnaround, when the provider stated one. */
  turnaround_days_text?: string | null;
  turnaround_raw?: string | null;
  /** Real scraped collection info. */
  sample_type?: string | null;
  collection_method?: string | null;
  /** Real recorded collection fee, when the provider charges one. */
  collection_fee_type?: string | null;
  collection_fee_amount?: number | null;
  /** Provider fee-rule explanation from unified_provider_tests. */
  collection_fee_note?: string | null;
  /** When the 6-hourly sync last confirmed the row on the provider site. */
  price_checked_at?: string | null;
  /** Real recorded clinical review position for this test. */
  clinical_review_type?: string | null;
  clinical_review_fee?: number | null;
  /** Provider product-packaging image (or on-brand stock photo). */
  image_url?: string | null;
  image_is_stock?: boolean | null;
  /** Why a search found it. Absent outside a search. */
  search_match?: SearchMatch;
}

const COLLECTION_FEE_TYPES = [
  "none",
  "fixed",
  "from",
  "varies",
  "self_arranged",
] as const;
const CLINICAL_REVIEW_TYPES = [
  "included",
  "optional",
  "gp_included",
  "consultant_included",
  "clinician_included",
  "not_included",
  "not_available",
] as const;

type CollectionFeeType = (typeof COLLECTION_FEE_TYPES)[number];
type ClinicalReviewType = (typeof CLINICAL_REVIEW_TYPES)[number];

/** Only accept values the comparison label maps understand; never guess. */
const toCollectionFeeType = (
  v: string | null | undefined,
): CollectionFeeType | null =>
  v && (COLLECTION_FEE_TYPES as readonly string[]).includes(v)
    ? (v as CollectionFeeType)
    : null;

const toClinicalReviewType = (
  v: string | null | undefined,
): ClinicalReviewType | null =>
  v && (CLINICAL_REVIEW_TYPES as readonly string[]).includes(v)
    ? (v as ClinicalReviewType)
    : null;

/**
 * Normalise the stored biomarkers_list JSON into plain strings.
 */
const toBiomarkerNames = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (entry && typeof entry === "object" && "value" in entry) {
        const value = (entry as { value?: unknown }).value;
        return typeof value === "string" ? value : "";
      }
      return "";
    })
    .filter((name) => name.trim().length > 0)
    .map(normaliseMedicalAcronyms);
};

/**
 * Transform raw test data from database into CompareTestData format.
 *
 * Every field comes from the listed row. Until 31/12/2026 this class also
 * typed an accreditation list per provider, scored "popularity" from words
 * in the test's name and guessed biomarkers from the description. Nothing
 * read the three, and all are gone: accreditation is read from the record
 * by provider (useProviderAccreditations), and the other two have no source.
 */
export class TestDataTransformer {
  /**
   * Transform a single test record. Null for a test with no price: the
   * comparison lists order and total by price, so it has no place in them,
   * and it must never show as £0.00.
   */
  static transformSingle(test: LiveTestRow): CompareTestData | null {
    if (typeof test.price !== "number" || !Number.isFinite(test.price))
      return null;
    const biomarkersList = toBiomarkerNames(test.biomarkers_list);
    // The stored count is the source of truth; never estimate it from copy, or
    // from the number of names we hold.
    const biomarkerCount =
      typeof test.biomarker_count === "number" && test.biomarker_count > 0
        ? test.biomarker_count
        : 0;
    return {
      id: test.id,
      name: test.test_name,
      provider: PROVIDER_NAMES[test.provider_id] || test.provider_id,
      providerId: test.provider_id,
      searchMatch: test.search_match,
      price: test.price,
      collection_routes: test.collection_routes,
      is_addon: test.is_addon ?? null,
      // No label is made up for a test without one.
      category: test.category ?? "",
      description: test.description || "",
      features: {
        turnaround: resolveTurnaround(test),
        collection:
          routeSummary(test.collection_routes) ?? resolveCollection(test),
      },
      providerLogo: PROVIDER_LOGOS[test.provider_id] || "/placeholder.svg",
      available: test.is_active ?? true,
      biomarkerCount,
      countLabel: test.count_label ?? null,
      biomarkersList,
      turnaroundDays:
        turnaroundInDays(test.turnaround_days_text) ??
        turnaroundInDays(test.turnaround_raw) ??
        undefined,
      userRating: undefined,
      url: test.url || undefined,
      url_verified: test.url_verified ?? null,
      collectionFeeType: toCollectionFeeType(test.collection_fee_type),
      collectionFeeAmount:
        typeof test.collection_fee_amount === "number"
          ? test.collection_fee_amount
          : null,
      collectionFeeNote: test.collection_fee_note ?? null,
      clinicalReviewType: toClinicalReviewType(test.clinical_review_type),
      clinicalReviewFee:
        typeof test.clinical_review_fee === "number"
          ? test.clinical_review_fee
          : null,
      clinicalReviewNote: TestDataTransformer.resolveClinicalReviewNote(test),
      image_url: typeof test.image_url === "string" ? test.image_url : null,
      image_is_stock:
        typeof test.image_is_stock === "boolean" ? test.image_is_stock : null,
    };
  }

  /**
   * Transform multiple test records
   */
  static transformMultiple(tests: LiveTestRow[]): CompareTestData[] {
    return tests.flatMap((test) => this.transformSingle(test) ?? []);
  }

  /**
   * Build a plain-English disclaimer for the clinical review cell when a
   * provider's optional add-on needs extra context.
   * Currently used for Medical Diagnosis's Premium Report add-on.
   */
  private static resolveClinicalReviewNote(test: LiveTestRow): string | null {
    if (test.provider_id !== "medical-diagnosis") return null;
    if (toClinicalReviewType(test.clinical_review_type) !== "optional")
      return null;
    const fee =
      typeof test.clinical_review_fee === "number"
        ? test.clinical_review_fee
        : null;
    if (fee === null || !(fee > 0)) return null;
    return `Medical Diagnosis offer a Premium Report service for an extra ${formatFeeAmount(fee)}.`;
  }
}
