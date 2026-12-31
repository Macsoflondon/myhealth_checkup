/**
 * Per-row upsert into `provider_tests` with provenance + safety rails.
 *
 * Guarantees:
 *  - Sets `last_validated_at` and `scrape_source_url` on every write.
 *  - Refuses to silently overwrite a positive `price` with 0 unless the
 *    caller explicitly asserts `outOfStock: true` (scrape evidence).
 *  - Computes `data_status` from field completeness.
 *  - Emits a history snapshot + change events (via writeHistorySnapshot).
 *  - Never throws — returns { ok, action, warnings, error }.
 */

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client type cannot be imported in a file the app also compiles
type SupabaseClient = any;

import { getErrorMessage } from "../errors.ts";
import { isJunkTestName } from "./isJunkTestName.ts";
import { writeHistorySnapshot, type ProviderTestSnapshot } from "./history.ts";

export interface UpsertResult {
  ok: boolean;
  action: "inserted" | "updated" | "skipped" | "error";
  providerTestId: string | null;
  warnings: string[];
  error?: string;
}

export interface UpsertOptions {
  scrapeRunId?: string | null;
  outOfStock?: boolean;
  /** If true, we allow price to go from >0 to null (product removed). */
  allowPriceClear?: boolean;
  /**
   * If true, an existing non-empty biomarkers_list may be replaced with null
   * or an empty list. Off by default: a parser miss must never wipe a list.
   */
  allowBiomarkerClear?: boolean;
}

function hasList(v: unknown): v is unknown[] {
  return Array.isArray(v) && v.length > 0;
}

/**
 * Safety rail: refuse to replace a stored non-empty biomarker list with
 * nothing unless the caller opts in. Returns the list and count to write.
 */
export function guardBiomarkerList(
  existing: Record<string, unknown> | null,
  incomingList: unknown,
  incomingCount: number | null | undefined,
  allowClear: boolean,
  warnings: string[],
): { list: unknown; count: number | null } {
  if (
    !hasList(incomingList) &&
    !allowClear &&
    existing &&
    hasList(existing.biomarkers_list)
  ) {
    warnings.push(
      "refused to replace existing biomarkers_list with an empty list without allowBiomarkerClear",
    );
    const kept = existing.biomarkers_list;
    return { list: kept, count: kept.length };
  }
  return {
    list: incomingList ?? null,
    count: incomingCount ?? null,
  };
}

const REQUIRED_FIELDS = [
  "price",
  "biomarker_count",
  "biomarkers_list",
  "turnaround_unit",
  "sample_type",
] as const;

function computeStatus(row: Record<string, unknown>): {
  status: "complete" | "partial" | "not_stated";
  score: number;
} {
  let filled = 0;
  for (const f of REQUIRED_FIELDS) {
    const v = row[f];
    if (v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0))
      filled++;
  }
  const score = filled / REQUIRED_FIELDS.length;
  if (score === 1) return { status: "complete", score };
  if (score === 0) return { status: "not_stated", score };
  return { status: "partial", score };
}

/**
 * Look up an existing row using the most stable keys first:
 *   1. (provider_id, provider_test_id)   — canonical external id/handle
 *   2. (provider_id, url)                 — canonical product URL
 *   3. (provider_id, test_name)           — legacy fallback
 * Guarantees we UPDATE rather than INSERT when either the handle or the
 * product URL has been seen before, even if display test_name has drifted.
 */
async function findExisting(
  supabase: SupabaseClient,
  providerId: string,
  providerTestId: string | null | undefined,
  testName: string,
  url?: string | null,
): Promise<Record<string, unknown> | null> {
  if (providerTestId) {
    const { data } = await supabase
      .from("provider_tests")
      .select("*")
      .eq("provider_id", providerId)
      .eq("provider_test_id", providerTestId)
      .maybeSingle();
    if (data) return data;
  }
  if (url) {
    const { data } = await supabase
      .from("provider_tests")
      .select("*")
      .eq("provider_id", providerId)
      .eq("url", url)
      .limit(1)
      .maybeSingle();
    if (data) return data;
  }
  const { data } = await supabase
    .from("provider_tests")
    .select("*")
    .eq("provider_id", providerId)
    .eq("test_name", testName)
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export async function upsertWithProvenance(
  supabase: SupabaseClient,
  input: ProviderTestSnapshot & {
    provider_test_id?: string | null;
    url?: string | null;
  },
  opts: UpsertOptions = {},
): Promise<UpsertResult> {
  const warnings: string[] = [];
  const {
    scrapeRunId = null,
    outOfStock = false,
    allowPriceClear = false,
    allowBiomarkerClear = false,
  } = opts;

  try {
    if (!input.provider_id || !input.test_name) {
      return {
        ok: false,
        action: "error",
        providerTestId: null,
        warnings,
        error: "provider_id and test_name are required",
      };
    }

    // Reject HTTP error pages / bot walls captured as products.
    if (isJunkTestName(input.test_name)) {
      return {
        ok: false,
        action: "skipped",
        providerTestId: null,
        warnings,
        error: `rejected junk test_name "${input.test_name}" (looks like an error page, not a product)`,
      };
    }

    const existing = await findExisting(
      supabase,
      input.provider_id,
      input.provider_test_id ?? null,
      input.test_name,
      input.url ?? input.scrape_source_url ?? null,
    );

    // Safety rail: refuse silent price wipes.
    let safePrice = input.price ?? null;
    if (existing && typeof existing.price === "number" && existing.price > 0) {
      if (safePrice === 0 && !outOfStock) {
        warnings.push(
          "refused to overwrite positive price with 0 (no out-of-stock evidence)",
        );
        safePrice = existing.price as number;
      } else if (safePrice === null && !allowPriceClear) {
        warnings.push(
          "refused to null out positive price without allowPriceClear",
        );
        safePrice = existing.price as number;
      }
    }

    const bio = guardBiomarkerList(
      existing,
      input.biomarkers_list,
      input.biomarker_count,
      allowBiomarkerClear,
      warnings,
    );

    const row: Record<string, unknown> = {
      provider_id: input.provider_id,
      test_name: input.test_name,
      price: safePrice,
      was_price: input.was_price ?? null,
      collection_fee: input.collection_fee ?? null,
      gp_review_fee: input.gp_review_fee ?? null,
      home_visit_fee: input.home_visit_fee ?? null,
      biomarker_count: bio.count,
      biomarkers_list: bio.list,
      turnaround_raw: input.turnaround_raw ?? null,
      turnaround_hours: input.turnaround_hours ?? null,
      turnaround_days: input.turnaround_days ?? null,
      turnaround_unit: input.turnaround_unit ?? null,
      sample_type: input.sample_type ?? null,
      collection_method: input.collection_method ?? null,
      in_stock: outOfStock ? false : (input.in_stock ?? true),
      scrape_source_url: input.scrape_source_url ?? input.url ?? null,
      url: input.url ?? input.scrape_source_url ?? null,
      last_validated_at: new Date().toISOString(),
      price_not_stated: safePrice === null,
      biomarkers_not_stated: !hasList(bio.list),
      turnaround_not_stated:
        !input.turnaround_unit || input.turnaround_unit === "not_stated",
    };

    if (input.provider_test_id) row.provider_test_id = input.provider_test_id;

    const { status, score } = computeStatus(row);
    row.data_status = status;
    row.field_completeness_score = score;

    let providerTestId: string | null = null;
    let action: UpsertResult["action"];

    // £0–£1 placeholder prices are scrape junk, not real products: keep the
    // row for audit but never let it go live or pollute aggregates.
    //
    // An explicit out-of-stock signal is legitimate evidence that the product
    // is temporarily unavailable, so the row stays listed (in_stock = false) —
    // but the junk price is never published with it. We fall back to the last
    // known good price, or to "price not stated" when there isn't one.
    const junkPrice = typeof safePrice === "number" && safePrice <= 1;

    if (junkPrice && outOfStock) {
      const lastKnown =
        existing &&
        typeof existing.price === "number" &&
        (existing.price as number) > 1
          ? (existing.price as number)
          : null;
      row.price = lastKnown;
      row.price_not_stated = lastKnown === null;
      safePrice = lastKnown;
      warnings.push(
        lastKnown === null
          ? "out_of_stock: placeholder price <= £1 discarded, price not stated"
          : "out_of_stock: placeholder price <= £1 discarded, last known price retained",
      );
      const restated = computeStatus(row);
      row.data_status = restated.status;
      row.field_completeness_score = restated.score;
    }

    // Only a genuinely in-stock junk price quarantines the row; an
    // out-of-stock row has already had its price neutralised above.
    const suspiciousPrice = !outOfStock && junkPrice;

    if (existing) {
      const wasActive = existing.is_active !== false;
      if (suspiciousPrice) {
        // Quarantine: a live row that now scrapes at <= £1 is pulled out of
        // the catalogue and aggregates until a real price comes back.
        row.is_active = false;
        if (wasActive) {
          warnings.push("suspicious_price: price <= £1, row deactivated");
        }
      } else if (
        !wasActive &&
        typeof existing.price === "number" &&
        (existing.price as number) <= 1 &&
        typeof safePrice === "number" &&
        safePrice > 1
      ) {
        // Self-healing: only rows quarantined for a suspicious price come
        // back. Rows deactivated for editorial/other reasons stay hidden.
        row.is_active = true;
        warnings.push(
          "reactivated: valid price replaced previous suspicious price",
        );
      }

      const { data, error } = await supabase
        .from("provider_tests")
        .update(row)
        .eq("id", existing.id as string)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      providerTestId = (data?.id as string) ?? (existing.id as string);
      action = "updated";
    } else {
      if (suspiciousPrice) {
        warnings.push("suspicious_price: price <= £1, inserted as inactive");
      }
      const { data, error } = await supabase
        .from("provider_tests")
        .insert({ ...row, is_active: !suspiciousPrice })
        .select("id")
        .maybeSingle();
      if (error) throw error;
      providerTestId = (data?.id as string) ?? null;
      action = "inserted";
    }

    // Fire-and-log history snapshot (never blocks the upsert result).
    // NOTE: providerTestId is the uuid PK of provider_tests, which is what
    // provider_test_history.provider_test_id (uuid) expects. The provider's
    // string external id lives in row.provider_test_id — spread it FIRST so
    // the uuid override wins.
    await writeHistorySnapshot(
      supabase,
      {
        ...input,
        ...row,
        provider_test_id: providerTestId,
      } as ProviderTestSnapshot,
      { scrapeRunId, previous: existing },
    );

    return { ok: true, action, providerTestId, warnings };
  } catch (err) {
    console.error("[upsert-with-provenance]", getErrorMessage(err));
    return {
      ok: false,
      action: "error",
      providerTestId: null,
      warnings,
      error: "the test could not be stored",
    };
  }
}
