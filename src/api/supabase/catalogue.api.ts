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
    // Only links in use. The promotion job marks a link discontinued when its
    // test is taken off sale or moves to another master test, and never deletes
    // it. Read with those, a test showed under its old master as well as its
    // new one: on 29 December 2026, 16 discontinued links still matched a
    // listed test and the tab counted 73 master tests without a listed test
    // where the database holds 78.
    readAll<CatalogueLink>((from, to) =>
      supabase
        .from("provider_test_mapping")
        .select(
          "test_master_id, provider_id, provider_test_uuid, provider_test_name",
        )
        .eq("availability_status", "available")
        .order("id")
        .range(from, to),
    ),
  ]);
  return { masters, listings, links };
}
