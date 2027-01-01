import type { SearchTestRow } from "@/lib/universalTestAdapter";
import { searchListedTests } from "@/services/search-listed-tests";
import { ApiResponse } from "./base";
import { supabase } from "@/integrations/supabase/client";

class TestsApi {
  /**
   * Search active provider_tests by provider, name, description, category and
   * the biomarkers each test measures, best match first. Prices and collection
   * routes come from unified_provider_tests. Every match is read: the 600 cheapest alone left
   * 37 of the 637 tests for "blood" out, and "price: high to low" opened on
   * the wrong one (31/12/2026).
   */
  async searchTests(searchTerm: string): Promise<ApiResponse<SearchTestRow[]>> {
    try {
      type Row = Omit<
        SearchTestRow,
        "collection_routes" | "count_label" | "search_match"
      >;
      const listed = () =>
        supabase
          .from("provider_tests")
          .select(
            "id, test_name, provider_id, category, canonical_category, description, biomarkers_list, biomarker_count, price, url, url_verified, image_url, sample_type, measurement_type, turnaround_days_text, home_kit_available, clinic_visit_available, is_addon, purchase_notes, source_section_label",
          )
          .eq("is_active", true)
          .order("price", { ascending: true })
          .order("id", { ascending: true });
      return {
        data: await searchListedTests<Row>(searchTerm, listed),
        error: null,
      };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }
}

export const testsApi = new TestsApi();
