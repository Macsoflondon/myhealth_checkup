/**
 * Single source of truth for prices, fees and totals shown on the site.
 *
 * Consumers keep their own provider_tests query for non-price metadata and
 * take every price field from the unified_provider_tests view, whose `id` is
 * provider_tests.id. The view holds the cheapest collection route. The other
 * routes are worked out here from the provider's fee rules and the test's own
 * cost columns, so no other file reads those.
 */
import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { CollectionFeeType } from "@/lib/comparisonFormat";
import { countWording } from "@/lib/measured-label";
import {
  collectionRoutes,
  type CollectionFeeRule,
  type FeeRuleRoute,
  type RouteOffer,
} from "@/lib/collection-routes";

const VIEW_PRICING_COLUMNS =
  "id, provider_id, is_addon, sample_type, sample_type_raw, home_kit_available, clinic_visit_available, price, collection_fee_type, collection_fee_amount, collection_fee_note, clinical_review_type, clinical_review_fee, total_expected_cost, price_checked_at, biomarker_count, biomarker_count_qualifier, measurement_type, food_count, panel_label";

/** What the test's own row says about each route. */
const ROUTE_COST_COLUMNS =
  "id, collection_fee_type, collection_fee, clinic_phlebotomy_cost, home_phlebotomy_option, home_phlebotomy_cost";

const IN_CHUNK = 200;

export interface ViewPricing {
  id: string;
  /** The provider's price for the test alone. */
  price: number | null;
  collection_fee_type: CollectionFeeType | null;
  collection_fee_amount: number | null;
  collection_fee_note: string | null;
  /** The whole test with its cheapest route. */
  total_expected_cost: number | null;
  price_checked_at: string | null;
  /**
   * The words to show in place of the bare number, or null when the number
   * says it: the provider's own words for its count ("Up to 150 biomarkers"),
   * or the listing's words for a list that names a panel nobody has itemised
   * ("21 tests listed, including 1 panel"). Not a price: it travels with them
   * because every surface that shows a test takes these fields from the
   * listing.
   */
  count_label: string | null;
  /** Every route the provider sells, cheapest first, each with its own total. */
  collection_routes: RouteOffer[];
}

export type ViewPricingFields = Omit<ViewPricing, "id">;

const FEE_TYPES: readonly CollectionFeeType[] = [
  "none",
  "fixed",
  "from",
  "varies",
  "self_arranged",
];

const RULE_ROUTES: readonly FeeRuleRoute[] = [
  "any",
  "home_kit",
  "clinic_only",
  "home_visit",
  "own_draw",
];

const toNum = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)))
    return Number(v);
  return null;
};

const toText = (v: unknown): string | null =>
  typeof v === "string" ? v : null;

const toFlag = (v: unknown): boolean | null =>
  typeof v === "boolean" ? v : null;

const toFeeType = (v: unknown): CollectionFeeType | null =>
  FEE_TYPES.find((type) => type === v) ?? null;

export function toFeeRule(
  row: Record<string, unknown>,
): CollectionFeeRule | null {
  const route = RULE_ROUTES.find((known) => known === row.route);
  const feeType = toFeeType(row.fee_type);
  if (!route || !feeType || typeof row.provider_id !== "string") return null;
  return {
    provider_id: row.provider_id,
    route,
    fee_type: feeType,
    fee_amount: toNum(row.fee_amount),
  };
}

/** One test's prices, from its view row, its own cost columns and the rules. */
export function toViewPricing(
  row: Record<string, unknown>,
  costs: Record<string, unknown> | undefined,
  rules: readonly CollectionFeeRule[],
): ViewPricing {
  const price = toNum(row.price);
  return {
    id: String(row.id ?? ""),
    price,
    collection_fee_type: toFeeType(row.collection_fee_type),
    collection_fee_amount: toNum(row.collection_fee_amount),
    collection_fee_note: toText(row.collection_fee_note),
    total_expected_cost: toNum(row.total_expected_cost),
    price_checked_at: toText(row.price_checked_at),
    count_label: countWording(row) ?? (toText(row.panel_label) || null),
    collection_routes: collectionRoutes(
      {
        provider_id: toText(row.provider_id),
        is_addon: toFlag(row.is_addon),
        price,
        sample_type: toText(row.sample_type),
        sample_type_raw: toText(row.sample_type_raw),
        home_kit_available: toFlag(row.home_kit_available),
        clinic_visit_available: toFlag(row.clinic_visit_available),
        clinical_review_type: toText(row.clinical_review_type),
        clinical_review_fee: toNum(row.clinical_review_fee),
        own_fee_type: toFeeType(costs?.collection_fee_type),
        collection_fee: toNum(costs?.collection_fee),
        clinic_phlebotomy_cost: toNum(costs?.clinic_phlebotomy_cost),
        home_phlebotomy_option: toFlag(costs?.home_phlebotomy_option),
        home_phlebotomy_cost: toNum(costs?.home_phlebotomy_cost),
      },
      rules,
    ),
  };
}

type Rows = Record<string, unknown>[];

async function fetchFeeRules(): Promise<CollectionFeeRule[]> {
  const { data, error } = await supabase
    .from("provider_collection_fee_rules")
    .select("provider_id, route, fee_type, fee_amount");
  if (error) throw error;
  return (data ?? []).flatMap((row) => toFeeRule(row) ?? []);
}

async function fetchChunk(
  ids: string[],
): Promise<{ priced: Rows; costs: Rows }> {
  const [priced, costs] = await Promise.all([
    supabase
      .from("unified_provider_tests")
      .select(VIEW_PRICING_COLUMNS)
      .in("id", ids),
    supabase.from("provider_tests").select(ROUTE_COST_COLUMNS).in("id", ids),
  ]);
  if (priced.error) throw priced.error;
  if (costs.error) throw costs.error;
  return {
    priced: (priced.data ?? []) as unknown as Rows,
    costs: (costs.data ?? []) as unknown as Rows,
  };
}

/** Rows with every price field from the view. Rows it does not list are dropped. */
export async function priceRows<T extends { id: unknown }>(
  rows: readonly T[],
): Promise<Array<T & ViewPricingFields>> {
  return mergeActiveRows(
    rows,
    await fetchViewPricing(rows.map((row) => String(row.id ?? ""))),
  );
}

/** View pricing keyed by provider_tests.id, read in batches of 200 ids. */
export async function fetchViewPricing(
  ids: readonly string[],
): Promise<Map<string, ViewPricing>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, ViewPricing>();
  if (unique.length === 0) return out;
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += IN_CHUNK)
    batches.push(unique.slice(i, i + IN_CHUNK));
  const [rules, ...chunks] = await Promise.all([
    fetchFeeRules(),
    ...batches.map(fetchChunk),
  ]);
  for (const { priced, costs } of chunks) {
    const costById = new Map(costs.map((row) => [String(row.id), row]));
    for (const row of priced) {
      const p = toViewPricing(row, costById.get(String(row.id)), rules);
      out.set(p.id, p);
    }
  }
  return out;
}

/** Stable React Query key fragment for a set of ids. */
function viewPricingKey(ids: readonly string[]): string {
  return Array.from(new Set(ids)).sort().join(",");
}

/** Query options for the pricing request, keyed by the ids it covers. */
export function viewPricingQueryOptions(ids: readonly string[]) {
  return {
    queryKey: ["view-pricing", viewPricingKey(ids)] as const,
    queryFn: async (): Promise<ViewPricing[]> =>
      Array.from((await fetchViewPricing(ids)).values()),
    staleTime: 5 * 60 * 1000,
  };
}

/** Fetch (or reuse cached) view pricing through React Query; one request per consumer. */
export async function loadViewPricing(
  queryClient: QueryClient,
  ids: readonly string[],
): Promise<Map<string, ViewPricing>> {
  if (ids.length === 0) return new Map();
  const rows = await queryClient.fetchQuery(viewPricingQueryOptions(ids));
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * Overwrite only the price fields on `row`. With no view entry the row keeps
 * its bare price and carries no fee, no total and no route, so nothing built
 * from provider_tests fee columns can be shown.
 */
export function mergeViewPricing<T extends object>(
  row: T,
  pricing: ViewPricing | undefined,
): T & ViewPricingFields {
  if (pricing) {
    const { id: _id, ...fields } = pricing;
    return { ...row, ...fields };
  }
  return {
    ...row,
    price: toNum((row as { price?: unknown }).price),
    collection_fee_type: null,
    collection_fee_amount: null,
    collection_fee_note: null,
    total_expected_cost: null,
    price_checked_at: null,
    count_label: null,
    collection_routes: [],
  };
}

/**
 * Merge view pricing into rows that only list active tests: a row with no
 * view entry is dropped rather than shown with an unreconciled price.
 */
export function mergeActiveRows<T extends { id: unknown }>(
  rows: readonly T[],
  pricing: Map<string, ViewPricing>,
): Array<T & ViewPricingFields> {
  const out: Array<T & ViewPricingFields> = [];
  for (const row of rows) {
    const p = pricing.get(String(row.id));
    if (p) out.push(mergeViewPricing(row, p));
  }
  return out;
}
