/**
 * Provider-scoped, exact-match application of externally scraped rows
 * (Apify datasets today) onto `provider_tests`.
 *
 * Safety rules — these exist because a fuzzy, provider-agnostic update once
 * made it possible to overwrite pricing across every provider at once:
 *   1. Every read and write is scoped with `.eq('provider_id', providerId)`.
 *   2. Matching is by stable identifier: the provider's product URL first,
 *      then an exact (case-insensitive, trimmed) test_name equality match.
 *      Never a substring/`ilike '%...%'` match.
 *   3. Zero matches or more than one match => skip the row entirely.
 *      Ambiguity must never write.
 *   4. A test counts as checked only when a price was read for it.
 */

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client type cannot be imported in a file the app also compiles
type SupabaseLike = any;

import { looksTruncated } from "./biomarkerParsers.ts";
import { listingTotal } from "./collection-routes.ts";
import { turnaroundColumns } from "./parseTurnaround.ts";

export interface ProviderDatasetRow {
  test_name?: string | null;
  url?: string | null;
  product_url?: string | null;
  base_price?: number | string | null;
  price?: number | string | null;
  clinic_fee?: number | string | null;
  clinic_phlebotomy_cost?: number | string | null;
  home_nurse_fee?: number | string | null;
  home_phlebotomy_cost?: number | string | null;
  gp_review_included?: boolean | null;
  biomarkers_list?: string[] | null;
  biomarker_count?: number | null;
  turnaround_raw?: string | null;
  [key: string]: unknown;
}

export interface UnmatchedItem {
  test_name: string | null;
  url: string | null;
  reason: "unmatched" | "ambiguous" | "no_identifier" | "no_fields";
  candidates?: number;
}

export interface ApplyResult {
  matched: number;
  updated: number;
  skipped_ambiguous: number;
  skipped_unmatched: number;
  unmatched: UnmatchedItem[];
  errors: { test_name: string | null; message: string }[];
}

/**
 * A plain amount: digits with at most two decimals. "From £49 to £99" is not
 * one, and stripping its other characters once made it 4999.
 */
function toNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const text = String(value).trim();
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : null;
}

/**
 * A price that may be stored, by the rule of upsertWithProvenance: £1 or less
 * is a placeholder and never replaces a price.
 */
function toPrice(value: unknown): number | null {
  const price = toNumber(value);
  return price !== null && price > 1 ? price : null;
}

interface Candidate {
  id: string;
  collection_fee_type: string | null;
  collection_fee_amount: number | null;
  clinical_review_type: string | null;
  clinical_review_fee: number | null;
}
const CANDIDATE_COLUMNS =
  "id, collection_fee_type, collection_fee_amount, clinical_review_type, clinical_review_fee";

/** Trailing-slash-insensitive URL variants for exact matching. */
function urlVariants(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const withoutSlash = trimmed.replace(/\/+$/, "");
  return Array.from(new Set([trimmed, withoutSlash, `${withoutSlash}/`]));
}

/** PostgREST `ilike` with no wildcards is a case-insensitive equality match. */
function escapeLikeLiteral(value: string): string {
  return value.replace(/([%_\\])/g, "\\$1");
}

export async function applyProviderRows(
  supabase: SupabaseLike,
  providerId: string,
  items: ProviderDatasetRow[],
  options: { scrapeSourceUrl?: string } = {},
): Promise<ApplyResult> {
  const result: ApplyResult = {
    matched: 0,
    updated: 0,
    skipped_ambiguous: 0,
    skipped_unmatched: 0,
    unmatched: [],
    errors: [],
  };

  const nowIso = new Date().toISOString();

  for (const item of items) {
    const name =
      typeof item.test_name === "string" ? item.test_name.trim() : "";
    const rawUrl =
      typeof (item.url ?? item.product_url) === "string"
        ? String(item.url ?? item.product_url).trim()
        : "";

    if (!name && !rawUrl) {
      result.skipped_unmatched++;
      result.unmatched.push({
        test_name: name || null,
        url: rawUrl || null,
        reason: "no_identifier",
      });
      continue;
    }

    // 1. Stable identifier first: the provider's product URL.
    let candidates: Candidate[] = [];
    if (rawUrl) {
      const { data, error } = await supabase
        .from("provider_tests")
        .select(CANDIDATE_COLUMNS)
        .eq("provider_id", providerId)
        .eq("is_active", true)
        .in("url", urlVariants(rawUrl))
        .limit(5);
      if (error) {
        result.errors.push({ test_name: name || null, message: error.message });
        continue;
      }
      candidates = data ?? [];
    }

    // 2. Fall back to exact, case-insensitive, trimmed name equality.
    if (candidates.length === 0 && name) {
      const { data, error } = await supabase
        .from("provider_tests")
        .select(CANDIDATE_COLUMNS)
        .eq("provider_id", providerId)
        .eq("is_active", true)
        .ilike("test_name", escapeLikeLiteral(name))
        .limit(5);
      if (error) {
        result.errors.push({ test_name: name || null, message: error.message });
        continue;
      }
      candidates = data ?? [];
    }

    if (candidates.length === 0) {
      result.skipped_unmatched++;
      result.unmatched.push({
        test_name: name || null,
        url: rawUrl || null,
        reason: "unmatched",
      });
      continue;
    }
    const [listed] = candidates;
    if (!listed || candidates.length > 1) {
      result.skipped_ambiguous++;
      result.unmatched.push({
        test_name: name || null,
        url: rawUrl || null,
        reason: "ambiguous",
        candidates: candidates.length,
      });
      continue;
    }

    result.matched++;

    const price = toPrice(item.base_price ?? item.price);
    const clinicFee = toNumber(item.clinic_fee ?? item.clinic_phlebotomy_cost);
    const homeFee = toNumber(item.home_nurse_fee ?? item.home_phlebotomy_cost);

    const patch: Record<string, unknown> = {};
    // The stamps say when the price was read, so a row without a readable
    // price leaves them alone and the 72-hour rule still sees an old price.
    if (price !== null)
      Object.assign(patch, {
        price,
        base_price: price,
        price_not_stated: false,
        total_expected_cost: listingTotal(
          price,
          {
            collection_fee_type: listed.collection_fee_type,
            collection_fee_amount: listed.collection_fee_amount,
          },
          {
            type: listed.clinical_review_type,
            fee: listed.clinical_review_fee,
          },
        ),
        scraped_at: nowIso,
        last_validated_at: nowIso,
      });
    if (clinicFee !== null) patch.clinic_phlebotomy_cost = clinicFee;
    if (homeFee !== null) patch.home_phlebotomy_cost = homeFee;
    if (typeof item.gp_review_included === "boolean")
      patch.gp_review_included = item.gp_review_included;
    if (
      Array.isArray(item.biomarkers_list) &&
      item.biomarkers_list.length > 0
    ) {
      // External datasets have arrived clipped to a fixed character budget
      // (labels such as "High-Densi", "Uric ac", "Pancrea"). Refuse them and
      // keep the stored list rather than publish a cut-off name.
      if (
        looksTruncated(item.biomarkers_list, toNumber(item.biomarker_count))
      ) {
        result.errors.push({
          test_name: name || null,
          message: `biomarkers_list rejected as truncated (${item.biomarkers_list.length} names, stated ${item.biomarker_count ?? "n/a"})`,
        });
      } else {
        patch.biomarkers_list = item.biomarkers_list;
        patch.biomarker_count = item.biomarkers_list.length;
      }
    }
    // Store turnaround only when it parses to hours or days, all four
    // columns from the same result; sentence fragments are dropped.
    const ta =
      typeof item.turnaround_raw === "string"
        ? turnaroundColumns(item.turnaround_raw)
        : null;
    if (ta) Object.assign(patch, ta);
    if (options.scrapeSourceUrl) patch.url_verified_at = nowIso;
    if (Object.keys(patch).length === 0) {
      result.unmatched.push({
        test_name: name || null,
        url: rawUrl || null,
        reason: "no_fields",
      });
      continue;
    }

    const { error: updateError } = await supabase
      .from("provider_tests")
      .update(patch)
      .eq("id", listed.id)
      .eq("provider_id", providerId);

    if (updateError) {
      result.errors.push({
        test_name: name || null,
        message: updateError.message,
      });
      continue;
    }
    result.updated++;
  }

  return result;
}
