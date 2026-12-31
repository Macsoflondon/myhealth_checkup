import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { priceRows } from "@/lib/viewPricing";
import { sanitiseSearchTerm } from "@/lib/search-term";
import { CANCER_SEARCH_TERMS } from "@/data/compare/cancerBiomarkers";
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

/** A test counts when its name, description or category holds a cancer term. */
export const CANCER_FILTER = CANCER_SEARCH_TERMS.flatMap((term) =>
  ["test_name", "description", "category_primary"].map(
    (column) => `${column}.ilike.%${sanitiseSearchTerm(term)}%`,
  ),
).join(",");

export async function getCancerTests() {
  const rows = await allRows<CancerRow>((from, to) =>
    supabase
      .from("unified_provider_tests")
      .select(COLUMNS)
      .or(CANCER_FILTER)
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
