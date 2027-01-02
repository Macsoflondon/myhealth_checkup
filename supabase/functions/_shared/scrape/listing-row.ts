// Turns what a provider's page states into provider_tests columns. The same
// columns are written when a sync refreshes a listing, brings one back or
// adds a new one, so a listing never depends on which path stored it.
//
// What the page does not state is stored as not stated, never guessed. No
// category is ever written here: the database rules choose it from the
// provider's own section (source_section).
import {
  collectionColumns,
  collectionMethod,
  type CollectionRoutes,
  type FeeColumns,
  sampleTypeChange,
} from "./collection-routes.ts";
import { descriptionColumns } from "./description.ts";
import { readMarkerEntries } from "./normaliseBiomarkers.ts";
import { resultTimeColumns } from "./parseTurnaround.ts";
import type { MeasurementType } from "./provider-markers.ts";
import type { PublishedMarkers } from "./review-items.ts";

/** A section of the provider's shop. */
export interface ShopSection {
  /** As provider_section_category_map stores it. */
  key: string;
  /** As the provider writes it. */
  label: string;
}

/** What a provider's page states about one test. Null means not stated. */
export interface ListingFacts {
  name: string;
  /** The product part of the page's address. */
  handle: string;
  url: string;
  price: number;
  inStock: boolean | null;
  routes: CollectionRoutes;
  /** Null when the provider's fee rules say it all: nothing is then stored. */
  fee: FeeColumns | null;
  /**
   * The price the provider shows as the one before a reduction (a Shopify
   * compare-at price, a struck-through price), or null when it shows none.
   */
  wasPrice: number | null;
  sample: string | null;
  /**
   * Null when what was read states no result time: a stored one is then
   * removed. Absent when the source does not hold it, or was not read in this
   * run: a stored one then stays.
   */
  turnaround?: string | null;
  description: string | null;
  markers: PublishedMarkers;
  measures: MeasurementType;
  /** The number of foods it states, which is no number of biomarkers. */
  foodCount?: number | null;
  /**
   * What the page says about a clinician reviewing the results: true when it
   * states one, false when it states there is none (clinician-review.ts).
   * Absent when the source does not hold it, or was not read in this run: a
   * stored answer then stays.
   */
  reviewed?: boolean | null;
  /** The provider's own shop sections, first the one it files the test under. */
  sections: readonly ShopSection[];
  imageUrl: string | null;
}

/** The stored values a refresh has to respect. */
export interface StoredListing {
  sample_type?: string | null;
}

type Columns = Record<string, unknown>;

/** What refreshedColumns() writes, to read back and compare. */
export const REFRESHED_COLUMNS = [
  "url",
  "scrape_source_url",
  "price",
  "base_price",
  "price_not_stated",
  "home_kit_available",
  "clinic_visit_available",
  "home_phlebotomy_option",
  "clinic_phlebotomy_cost",
  "home_phlebotomy_cost",
  "collection_fee_type",
  "collection_fee_amount",
  "in_stock",
  "sample_type",
  "turnaround_raw",
  "turnaround_days",
  "turnaround_hours",
  "turnaround_unit",
  "turnaround_days_text",
  "turnaround_not_stated",
  "description_scraped",
  "description",
  "description_source",
  "biomarkers_not_stated",
  "gp_review_included",
  "original_price",
  "was_price",
] as const;

/**
 * The was price as stored: what the provider shows now, and only when it is
 * above the price. Empty otherwise, so one from an older run never stays. It
 * is never worked out. Both columns hold it: the site and the listing read
 * original_price, Crux Control lists was_price.
 */
export function wasPriceColumns(
  price: number,
  wasPrice: number | null | undefined,
): { original_price: number | null; was_price: number | null } {
  const was =
    typeof wasPrice === "number" &&
    Number.isFinite(wasPrice) &&
    wasPrice - price >= 0.005
      ? Math.round(wasPrice * 100) / 100
      : null;
  return { original_price: was, was_price: was };
}

/**
 * The columns every run refreshes from the provider's page. The total is not
 * among them: the database works it out when it stores the row.
 */
export function refreshedColumns(
  facts: ListingFacts,
  stored: StoredListing,
  stamp: string,
): Columns {
  const columns: Columns = {
    url: facts.url,
    scrape_source_url: facts.url,
    price: facts.price,
    base_price: facts.price,
    price_not_stated: false,
    last_validated_at: stamp,
    ...collectionColumns(facts.routes),
    ...facts.fee,
    ...wasPriceColumns(facts.price, facts.wasPrice),
  };
  // Written on every read, as stated or not stated: a review the page no longer
  // states must not stay claimed.
  if (facts.reviewed !== undefined)
    columns["gp_review_included"] = facts.reviewed;
  if (facts.inStock !== null) columns["in_stock"] = facts.inStock;
  const sample = sampleTypeChange(stored.sample_type, facts.sample);
  if (sample) columns["sample_type"] = sample;
  if (facts.turnaround !== undefined)
    Object.assign(columns, resultTimeColumns(facts.turnaround));
  // The provider's own words, or empty: a stored description the page no
  // longer gives is removed.
  Object.assign(columns, descriptionColumns(facts.description, stamp));
  return columns;
}

/** Whether a sample is blood: a page that states none is a blood test here. */
const isBlood = (sample: string | null): boolean =>
  sample === null || /blood|venous|finger|capillary/i.test(sample);

/** Without these the table's defaults would claim a home kit. */
const NO_ROUTE_STATED = {
  home_kit_available: null,
  clinic_visit_available: null,
  home_phlebotomy_option: null,
  clinic_phlebotomy_cost: null,
  home_phlebotomy_cost: null,
};

/** A complete row for a test the catalogue does not hold yet. */
export function newListing(
  providerId: string,
  facts: ListingFacts,
  stamp: string,
): Columns & { provider_id: string; test_name: string } {
  const { names, stated } = readMarkerEntries(facts.markers.list);
  const list = names.length > 0 ? names : null;
  const count = facts.markers.count ?? stated;
  const refreshed = refreshedColumns(facts, {}, stamp);
  const timed = typeof refreshed["turnaround_days_text"] === "string";
  const routed = "home_kit_available" in refreshed;
  const [section] = facts.sections;
  return {
    provider_id: providerId,
    provider_test_id: facts.handle,
    test_name: facts.name,
    ...(routed ? { policy_source_url: facts.url } : NO_ROUTE_STATED),
    ...refreshed,
    url_verified: true,
    url_verified_at: stamp,
    sample_type: facts.sample,
    collection_method: collectionMethod(facts.routes, facts.sample),
    test_type: isBlood(facts.sample)
      ? "Blood"
      : facts.routes.kit === undefined
        ? null
        : "Home test kit",
    measurement_type: facts.measures,
    biomarkers_list: list,
    biomarker_count:
      count === null ? (list?.length ?? null) : Math.max(count, names.length),
    biomarker_count_qualifier:
      count !== null && count >= names.length
        ? (facts.markers.qualifier ?? null)
        : null,
    food_count: facts.foodCount ?? null,
    biomarkers_not_stated: !list,
    ...(timed ? {} : resultTimeColumns(null)),
    ...(section
      ? {
          source_section: section.key,
          source_section_label: facts.sections
            .map(({ label }) => label)
            .join(", "),
        }
      : {}),
    ...(facts.imageUrl ? { image_url: facts.imageUrl } : {}),
    is_addon: false,
    is_active: true,
    data_status:
      list && timed && facts.sample && facts.description
        ? "complete"
        : "partial",
    scraped_at: stamp,
    updated_at: stamp,
  };
}

/** What a new listing shows as not stated, for the run's review items. */
export function notStated(facts: ListingFacts): string[] {
  return [
    facts.sample ? "" : "sample type",
    facts.turnaround ? "" : "result time",
    facts.markers.list ? "" : "biomarker list",
    facts.imageUrl ? "" : "picture",
  ].filter(Boolean);
}
