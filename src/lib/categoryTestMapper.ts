import { turnaroundSortDays } from "@/lib/resolve-test-fields";
import { isTestAddon } from "@/lib/test-addon-status";
import { CategoryTestItem } from "@/components/category/CategoryPageLayout";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";
import { testListings, type TestListing } from "@/lib/collectionVariants";
import { categoryMenuIconFor } from "@/components/header/menuIcons";
import {
  priceHeadline,
  routeSummary,
  type RouteOffer,
} from "@/lib/collection-routes";

const PROVIDER_NAMES: Record<string, string> = {
  medichecks: "Medichecks",
  "goodbody-clinic": "Goodbody Clinic",
  "lola-health": "Lola Health",
  randox: "Randox Health",
  "london-medical-laboratory": "London Medical Laboratory",
  "london-health-company": "London Health Company",
  clinilabs: "Clinilabs",
  "sports-blood-tests": "EDGE",
  "medical-diagnosis": "Medical Diagnosis",
};

export const BADGE_COLOR_BY_CATEGORY: Record<string, string> = {
  "womens-health": categoryMenuIconFor("Women's Health").color,
  "mens-health": categoryMenuIconFor("Men's Health").color,
  fertility: categoryMenuIconFor("Fertility - Prenatal").color,
  "sexual-health": categoryMenuIconFor("General Wellness").color,
  hormones: categoryMenuIconFor("General Wellness").color,
  thyroid: categoryMenuIconFor("General Wellness").color,
  heart: categoryMenuIconFor("General Wellness").color,
  gut: categoryMenuIconFor("General Wellness").color,
  vitamins: categoryMenuIconFor("General Wellness").color,
  "cancer-screening": categoryMenuIconFor("Cancer Screening").color,
  "sports-performance": categoryMenuIconFor("Sports & Fitness").color,
  "general-health": categoryMenuIconFor("General Wellness").color,
  "at-home": categoryMenuIconFor("At Home Test Kits").color,
};

/** Columns required to build a CategoryTestItem from provider_tests. */
export const CATEGORY_TEST_COLUMNS =
  "id,provider_id,test_name,price,url,url_verified,image_url,biomarker_count,turnaround_days_text,is_popular,popularity_rank,sample_type,home_kit_available,clinic_visit_available,category,source_section_label,canonical_category,is_addon,purchase_notes,in_stock";

export interface ProviderTestRow {
  id: string;
  provider_id: string;
  test_name: string;
  description?: string | null;
  price: number | null;
  url: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  image_url: string | null;
  biomarker_count: number | null;
  count_label?: string | null;
  biomarkers_list?: unknown;
  turnaround_days_text: string | null;
  is_popular: boolean | null;
  popularity_rank: number | null;
  sample_type: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
  /** Every route with its own whole price, merged by viewPricing. */
  collection_routes: readonly RouteOffer[];
  category: string | null;
  source_section_label: string | null;
  canonical_category: string | null;
  is_addon?: boolean | null;
  purchase_notes?: string | null;
  in_stock?: boolean | null;
}

/** Maps a priced provider_tests row into the shared category card shape. */
export function mapProviderTestRow(
  row: ProviderTestRow,
  badgeColor: string,
  listing: TestListing = { listingId: row.id, routes: row.collection_routes },
): CategoryTestItem {
  const providerName = PROVIDER_NAMES[row.provider_id] || row.provider_id;
  const isAddon = isTestAddon(row);
  const testPrice = row.price ?? null;
  const headline = priceHeadline({
    price: testPrice,
    is_addon: isAddon,
    collection_routes: listing.routes,
  });
  const biomarkers = normalizeBiomarkers(row.biomarkers_list);
  const turnaroundDays = turnaroundSortDays(row.turnaround_days_text);
  // Neither flag true falls through to "Home Kit" below only by omission —
  // that previously claimed home-kit availability for a row with no real
  // support for it (2 live Medichecks rows as of 2026-10-20). Must read as
  // genuinely unknown, not default to either option.
  const collection =
    routeSummary(listing.routes) ??
    (row.home_kit_available && row.clinic_visit_available
      ? "Home Kit / Clinic"
      : row.home_kit_available
        ? "Home Kit"
        : row.clinic_visit_available
          ? "Clinic"
          : null);

  return {
    id: listing.listingId,
    providerId: row.provider_id,
    popular: !!row.is_popular,
    category: row.category || row.canonical_category || null,
    badgeColor,
    provider: providerName,
    testPrice,
    routes: listing.routes,
    priceNum: headline.amount,
    price: `${headline.text} (${headline.shortLabel})`,
    turnaround: row.turnaround_days_text || null,
    turnaroundDays,
    // The number the provider states. A card names its list beside it.
    biomarkerCount: row.biomarker_count || null,
    countLabel: row.count_label ?? null,
    title: row.test_name,
    desc: row.description === undefined ? undefined : row.description || null,
    detailsDeferred:
      row.description === undefined && row.biomarkers_list === undefined,
    biomarkers,
    collection,
    url: row.url || undefined,
    url_verified: row.url_verified ?? null,
    imageUrl: row.image_url || undefined,
    isAddon,
    purchaseNotes: row.purchase_notes ?? null,
    homeKitAvailable: row.home_kit_available,
    clinicVisitAvailable: row.clinic_visit_available,
    inStock: row.in_stock ?? null,
  };
}

/**
 * One card for the home kit and one for the blood draw when a test is sold
 * both ways, each with its own prices. Otherwise one card.
 */
export function mapProviderTestRowVariants(
  row: ProviderTestRow,
  badgeColor: string,
): CategoryTestItem[] {
  return testListings(row.id, row.collection_routes).map((listing) =>
    mapProviderTestRow(row, badgeColor, listing),
  );
}
