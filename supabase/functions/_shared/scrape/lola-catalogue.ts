/**
 * Lola Health catalogue rules: which options a product page offers, what each
 * adds to the price, and which of its products are tests.
 *
 * Pure TypeScript (no Deno or browser APIs) so the page sync, the switched-off
 * lola-health-scraper and the web app's unit tests read the same rules. It
 * holds no biomarker list and no result time: those are what Lola's page
 * states, or empty (src/lib/ci/__tests__/no-typed-sync-facts.test.ts).
 */

import {
  collectionColumns,
  type CollectionColumns,
  collectionFee,
  type CollectionRoutes,
  type FeeColumns,
} from "./collection-routes.ts";

// ---------------------------------------------------------------------------
// Price model
// ---------------------------------------------------------------------------

export interface LolaVariant {
  title: string;
  price: number | string;
}

export interface LolaPriceModel {
  price: number;
  base_price: number;
  clinic_phlebotomy_cost: number;
  home_phlebotomy_cost: number;
  /**
   * Collection flags are only asserted when the variants prove them (more
   * than one priced variant). Single-variant products omit them so the
   * name-based defaults from lolaCollectionDefaults() stay in force.
   */
  clinic_visit_available?: boolean;
  home_phlebotomy_option?: boolean;
  home_kit_available?: boolean;
}

// Lola renamed its options in December 2026: "Book a venous draw at a clinic"
// is now "At a clinic", "Phlebotomist for a Home Visit" is "Home visit". Both
// wordings are read.
const CLINIC_VARIANT = /\bat a clinic\b/i;
const HOME_VISIT_VARIANT = /\bhome visit\b/i;
const SELF_KIT_VARIANT = /autodraw|finger\s*-?prick/i;
const SELF_ARRANGED_VARIANT = /arrange your own/i;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Turn Lola's Shopify variants into the platform's price model: `price` is
 * the lowest variant (the kit price) and phlebotomy is stored separately as
 * the difference between each draw variant and that kit price. Returns null
 * when the variants carry no usable price. Single-variant products carry no
 * collection flags.
 */
export function lolaPriceModel(
  variants: readonly LolaVariant[],
): LolaPriceModel | null {
  const priced = variants
    .map((v) => ({ title: v.title, price: Number(v.price) }))
    .filter((v) => Number.isFinite(v.price) && v.price > 0);
  if (priced.length === 0) return null;
  const kit = Math.min(...priced.map((v) => v.price));
  if (priced.length === 1) {
    return {
      price: kit,
      base_price: kit,
      clinic_phlebotomy_cost: 0,
      home_phlebotomy_cost: 0,
    };
  }
  const clinic = priced.find((v) => CLINIC_VARIANT.test(v.title));
  const home = priced.find((v) => HOME_VISIT_VARIANT.test(v.title));
  const clinicFee = clinic ? round2(clinic.price - kit) : 0;
  const homeFee = home ? round2(home.price - kit) : 0;
  return {
    price: kit,
    base_price: kit,
    clinic_phlebotomy_cost: clinicFee,
    home_phlebotomy_cost: homeFee,
    clinic_visit_available: !!clinic,
    home_phlebotomy_option: !!home,
    home_kit_available: priced.some((v) => SELF_KIT_VARIANT.test(v.title)),
  };
}

/**
 * The ways to give a sample that a page's options prove, each with what it
 * adds to the lowest price. Null when the page offers a single option, or
 * options with names we do not know: neither proves anything about a draw.
 */
export function lolaRoutes(
  variants: readonly LolaVariant[],
): CollectionRoutes | null {
  const priced = variants
    .map((v) => ({ title: v.title, price: Number(v.price) }))
    .filter((v) => Number.isFinite(v.price) && v.price > 0);
  if (priced.length < 2) return null;
  const lowest = Math.min(...priced.map((v) => v.price));
  const routes: CollectionRoutes = {};
  for (const [route, title] of [
    ["kit", SELF_KIT_VARIANT],
    ["own", SELF_ARRANGED_VARIANT],
    ["clinic", CLINIC_VARIANT],
    ["nurse", HOME_VISIT_VARIANT],
  ] as const) {
    const prices = priced
      .filter((v) => title.test(v.title))
      .map((v) => v.price);
    if (prices.length > 0) routes[route] = round2(Math.min(...prices) - lowest);
  }
  return Object.keys(routes).length > 0 ? routes : null;
}

/** The collection columns one product page's options prove, or null. */
export function lolaCollectionColumns(
  variants: readonly LolaVariant[],
): (CollectionColumns & FeeColumns) | null {
  const routes = lolaRoutes(variants);
  const columns = routes && collectionColumns(routes);
  return columns ? { ...columns, ...collectionFee(routes) } : null;
}

/** True when the model carries variant-derived collection flags. */
export function hasLolaVariantFlags(model: LolaPriceModel): boolean {
  return (
    model.clinic_visit_available !== undefined &&
    model.home_kit_available !== undefined &&
    model.home_phlebotomy_option !== undefined
  );
}

/**
 * Shopify product types Lola uses for tests, lower-cased. On 14/10/2026 the
 * same feed also carried prescription and pharmacy medicines (types such as
 * "Weight loss", "Erectile dysfunction", "Hair loss") and gift cards. The
 * platform compares diagnostic tests only and must never list a medicine,
 * so any other type is skipped. A new test type stays out until it is added
 * here.
 */
export const LOLA_TEST_PRODUCT_TYPES: ReadonlySet<string> = new Set([
  "add-on",
  "health check",
  "biological-age",
]);

export function isLolaTestProduct(
  productType: string | null | undefined,
): boolean {
  const type = String(productType ?? "")
    .trim()
    .toLowerCase();
  return LOLA_TEST_PRODUCT_TYPES.has(type);
}

/**
 * Lola's posted DNA kits (TruAge / TruHealth / Biological Kit) are home kits;
 * everything else is a venous draw (home visit or clinic).
 */
export const LOLA_POSTED_KIT_PATTERN =
  /truage|truhealth|tru\s*diagnostic|biological\s*kit|dna/i;

export interface LolaCollectionFields {
  sample_type: string;
  collection_method: string;
  home_kit_available: boolean;
  clinic_visit_available: boolean;
  home_phlebotomy_option?: boolean;
}

/** Name-based collection defaults, used when the variants prove nothing. */
export function lolaCollectionDefaults(
  title: string,
  slug: string,
): LolaCollectionFields {
  return LOLA_POSTED_KIT_PATTERN.test(`${title} ${slug}`)
    ? {
        sample_type: "Finger-prick",
        collection_method: "Home kit",
        home_kit_available: true,
        clinic_visit_available: false,
      }
    : {
        sample_type: "Venous",
        collection_method: "Phlebotomy (nurse visit or clinic)",
        home_kit_available: false,
        clinic_visit_available: true,
      };
}

/**
 * The scraper's merge: name-based defaults, overridden by variant flags and
 * sample type only for multi-variant products.
 */
export function lolaCollectionFields(
  title: string,
  slug: string,
  model: LolaPriceModel | null,
): LolaCollectionFields {
  const defaults = lolaCollectionDefaults(title, slug);
  if (
    !model ||
    model.clinic_visit_available === undefined ||
    model.home_kit_available === undefined ||
    model.home_phlebotomy_option === undefined
  ) {
    return defaults;
  }
  return {
    ...defaults,
    clinic_visit_available: model.clinic_visit_available,
    home_kit_available: model.home_kit_available,
    home_phlebotomy_option: model.home_phlebotomy_option,
    sample_type: lolaSampleType(model) ?? defaults.sample_type,
  };
}

/** Sample type matching the variants; null when the variants prove nothing. */
export function lolaSampleType(model: LolaPriceModel): string | null {
  if (!hasLolaVariantFlags(model)) return null;
  const venous = model.clinic_visit_available || model.home_phlebotomy_option;
  if (model.home_kit_available && venous) return "Finger-prick or venous";
  if (venous) return "Venous";
  return null;
}
