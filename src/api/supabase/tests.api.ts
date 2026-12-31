import type { SearchTestRow } from "@/lib/universalTestAdapter";
import { sanitiseSearchTerm } from "@/lib/search-term";
import { priceRows } from "@/lib/viewPricing";
import { ApiResponse } from "./base";
import { supabase } from "@/integrations/supabase/client";

class TestsApi {
  /**
   * Search active provider_tests by name, description, category and
   * canonical category. Prices and collection routes come from
   * unified_provider_tests.
   */
  async searchTests(searchTerm: string): Promise<ApiResponse<SearchTestRow[]>> {
    try {
      const safe = sanitiseSearchTerm(searchTerm);
      if (!safe) return { data: [], error: null };
      const { data, error } = await supabase
        .from("provider_tests")
        .select(
          "id, test_name, provider_id, category, canonical_category, description, biomarkers_list, biomarker_count, price, url, url_verified, image_url, sample_type, measurement_type, turnaround_days_text, home_kit_available, clinic_visit_available, is_addon, purchase_notes, source_section_label",
        )
        .eq("is_active", true)
        .or(
          [
            `test_name.ilike.%${safe}%`,
            `description.ilike.%${safe}%`,
            `category.ilike.%${safe}%`,
            `canonical_category.ilike.%${safe}%`,
          ].join(","),
        )
        .order("price", { ascending: true })
        .limit(600);

      if (error) return { data: null, error };
      const rows = (data ?? []) as unknown as Omit<
        SearchTestRow,
        "collection_routes"
      >[];
      return { data: await priceRows(rows), error: null };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }
}

export const testsApi = new TestsApi();
