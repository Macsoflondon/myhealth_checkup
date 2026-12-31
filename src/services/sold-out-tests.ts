import { supabase } from "@/integrations/supabase/client";
import { baseTestId } from "@/lib/collectionVariants";
import { soldOutIds } from "@/lib/stock";
import { publicCatalogueRead } from "@/services/public-catalogue-memo";

/**
 * The ids of the listed tests their provider has sold out
 * (unified_provider_tests.in_stock is false). A test of unknown stock is not
 * in the list.
 */
export function fetchSoldOutTestIds(): Promise<string[]> {
  return publicCatalogueRead("sold-out-tests", async () => {
    const { data, error } = await supabase
      .from("unified_provider_tests")
      .select("id, in_stock")
      .eq("in_stock", false);
    if (error) throw error;
    return soldOutIds(data ?? []);
  });
}

/**
 * The sold-out ids as a set, for a service that ranks tests. A failed read
 * gives an empty set: stock that is not known changes nothing, and the page's
 * own read of the list (the root route) reports the failure.
 */
export async function soldOutTestIdSet(
  read: () => Promise<readonly string[]> = fetchSoldOutTestIds,
): Promise<ReadonlySet<string>> {
  try {
    return new Set(await read());
  } catch {
    return new Set();
  }
}

/**
 * The rows a ranking may choose from: every row but the sold-out tests. A
 * "cheapest" pick, a comparison panel and a guide's list of providers all go
 * through here, so none offers a test nobody can buy today.
 */
export async function withoutSoldOut<T extends { id?: unknown }>(
  rows: readonly T[],
  read: () => Promise<readonly string[]> = fetchSoldOutTestIds,
): Promise<T[]> {
  const soldOut = await soldOutTestIdSet(read);
  if (soldOut.size === 0) return [...rows];
  return rows.filter(
    (row) => typeof row.id !== "string" || !soldOut.has(baseTestId(row.id)),
  );
}
