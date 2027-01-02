import type { SearchMatch } from "@/lib/search-match";
/**
 * Core entity type definitions
 * Single source of truth for all entity interfaces
 */
import type { RouteOffer } from "@/lib/collection-routes";

interface Test {
  id: string;
  name: string;
  provider: string;
  price: number | null;
  category: string;
  description: string;
  available: boolean;
}

interface TestFeatures {
  turnaround: string;
  collection: string;
}

export interface CompareTestData extends Test {
  features: TestFeatures;
  /** The provider's id. `provider` is its name, which is no id for two of them. */
  providerId?: string;
  /** Why a search found it. Absent outside a search. */
  searchMatch?: SearchMatch;
  providerLogo: string;
  dataSource?: "live" | "cache" | "database";
  lastUpdated?: string;
  biomarkerCount?: number;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  countLabel?: string | null;
  biomarkersList?: string[];
  turnaroundDays?: number;
  userRating?: number;
  url?: string; // Provider booking URL
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  is_addon?: boolean | null;
  /**
   * Every way to give the sample with its own whole price, cheapest first.
   * `price` is the test alone. Show it through priceHeadline(), never bare.
   */
  collection_routes: readonly RouteOffer[] | null;

  // Standardised comparison fields (optional — populated from DB when available)
  sampleTypeCode?:
    | "finger_prick"
    | "venous"
    | "saliva"
    | "urine"
    | "stool"
    | "buccal_swab"
    | "multiple"
    | null;
  collectionMethod?:
    | "home_kit"
    | "clinic"
    | "home_visit"
    | "mobile_phleb"
    | "third_party_phleb"
    | "self_arranged"
    | "multiple"
    | null;
  collectionFeeType?:
    "none" | "fixed" | "from" | "varies" | "self_arranged" | null;
  collectionFeeAmount?: number | null;
  collectionFeeNote?: string | null;
  clinicalReviewType?:
    | "included"
    | "optional"
    | "gp_included"
    | "consultant_included"
    | "clinician_included"
    | "not_included"
    | "not_available"
    | null;
  clinicalReviewFee?: number | null;
  clinicalReviewNote?: string | null;

  /** Provider product-packaging image shown as the card's resting state. */
  image_url?: string | null;
  /** True when image_url is an on-brand generic stock photo, not a provider product photo. */
  image_is_stock?: boolean | null;
}
