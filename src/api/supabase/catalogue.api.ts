import { supabase } from "@/integrations/supabase/client";
import type {
  CatalogueLink,
  Listing,
  MasterTest,
} from "@/lib/admin/catalogue-rows";
import { readAll } from "./read-all";

export interface Catalogue {
  masters: MasterTest[];
  /** Tests on sale on the site now. */
  listings: Listing[];
  links: CatalogueLink[];
}

export async function fetchCatalogue(): Promise<Catalogue> {
  const [masters, listings, links] = await Promise.all([
    readAll<MasterTest>((from, to) =>
      supabase
        .from("tests_master")
        .select("id, test_name, category, sample_type, biomarkers")
        .eq("is_active", true)
        .order("id")
        .range(from, to),
    ),
    readAll<Listing>((from, to) =>
      supabase
        .from("provider_tests")
        .select("id, test_name, provider_id, price, category")
        .eq("is_active", true)
        .order("id")
        .range(from, to),
    ),
    readAll<CatalogueLink>((from, to) =>
      supabase
        .from("provider_test_mapping")
        .select(
          "test_master_id, provider_id, provider_test_uuid, provider_test_name",
        )
        .order("id")
        .range(from, to),
    ),
  ]);
  return { masters, listings, links };
}
