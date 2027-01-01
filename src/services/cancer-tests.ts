import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { priceRows } from "@/lib/viewPricing";
import { allRows } from "../../supabase/functions/_shared/all-rows";

/** What the comparison page shows. The view holds a dozen columns more. */
const COLUMNS =
  "id, test_name, provider_id, description, category_primary, sample_type, biomarker_count, biomarkers_list, turnaround_days_text, home_kit_available, clinic_visit_available, url, url_verified, image_url, collection_method, clinical_review_type, clinical_review_fee, is_addon, updated_at";

type CancerRow = Pick<
  Database["public"]["Views"]["unified_provider_tests"]["Row"],
  | "id"
  | "test_name"
  | "provider_id"
  | "description"
  | "category_primary"
  | "sample_type"
  | "biomarker_count"
  | "biomarkers_list"
  | "turnaround_days_text"
  | "home_kit_available"
  | "clinic_visit_available"
  | "url"
  | "url_verified"
  | "image_url"
  | "collection_method"
  | "clinical_review_type"
  | "clinical_review_fee"
  | "is_addon"
  | "updated_at"
>;

/**
 * The tests the listing files under cancer, as on /tests/cancer. Until
 * 01/01/2027 any test whose description held "liver", "marker", "screening"
 * or the letters "cea" ("pharmaceutical") counted: 375 of 765 tests, a
 * vitamin B12 add-on and a bilirubin test among them, stood here as cancer
 * screening tests. The listing files 39 there.
 */
export async function getCancerTests() {
  const rows = await allRows<CancerRow>((from, to) =>
    supabase
      .from("unified_provider_tests")
      .select(COLUMNS)
      .eq("category_primary", "cancer-screening")
      .order("test_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return (await priceRows(rows)).map((row) => ({
    ...row,
    id: row.id ?? undefined,
    test_name: row.test_name ?? undefined,
    provider_id: row.provider_id ?? undefined,
    category: row.category_primary,
  }));
}
