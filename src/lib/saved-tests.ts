/**
 * What the catalogue lists now for the tests a member saved.
 *
 * A saved test keeps the name, provider and price of the day it was saved.
 * The dashboard shows the kept name and provider, and reads everything that
 * can change from the listing: the price with its collection route, and the
 * provider id its own page needs.
 */
import { supabase } from "@/integrations/supabase/client";
import { priceHeadline, type PriceHeadline } from "@/lib/collection-routes";
import { isUuid } from "@/lib/is-uuid";
import { fetchViewPricing } from "@/lib/viewPricing";

export interface SavedTestNow {
  id: string;
  providerId: string;
  /** The price the listing gives now, with the route it buys. */
  headline: PriceHeadline;
}

/** Stable key fragment for a set of saved test ids. */
export const savedTestsKey = (ids: readonly string[]): string =>
  Array.from(new Set(ids)).sort().join(",");

/**
 * The listed rows for these test ids, by id. A test the catalogue no longer
 * lists has no entry. Throws when the read fails.
 */
export async function fetchSavedTestsNow(
  ids: readonly string[],
): Promise<Map<string, SavedTestNow>> {
  // One id that is not a UUID makes the database refuse the whole read.
  const listable = Array.from(new Set(ids)).filter(isUuid);
  const out = new Map<string, SavedTestNow>();
  if (listable.length === 0) return out;

  const [listed, pricing] = await Promise.all([
    supabase
      .from("unified_provider_tests")
      .select("id, provider_id, is_addon")
      .in("id", listable),
    fetchViewPricing(listable),
  ]);
  if (listed.error) throw listed.error;

  for (const row of listed.data ?? []) {
    if (!row.id || !row.provider_id) continue;
    const priced = pricing.get(row.id);
    out.set(row.id, {
      id: row.id,
      providerId: row.provider_id,
      headline: priceHeadline({
        price: priced?.price ?? null,
        is_addon: row.is_addon,
        collection_routes: priced?.collection_routes ?? null,
      }),
    });
  }
  return out;
}
