import { supabase } from "@/integrations/supabase/client";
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
