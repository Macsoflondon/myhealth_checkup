import type { SearchTestRow } from "@/lib/universalTestAdapter";
import { searchFilters } from "@/lib/search-term";
import { priceRows } from "@/lib/viewPricing";
import { withTestsNamingBiomarker } from "@/services/tests-naming-biomarker";
import { allRows } from "../../../supabase/functions/_shared/all-rows";
import { ApiResponse } from "./base";
import { supabase } from "@/integrations/supabase/client";

class TestsApi {
  /**
   * Search active provider_tests by name, description, category, canonical
   * category and the biomarkers each test measures. Prices and collection routes come from
   * unified_provider_tests. Every match is read: the 600 cheapest alone left
   * 37 of the 637 tests for "blood" out, and "price: high to low" opened on
   * the wrong one (31/12/2026).
   */
  async searchTests(searchTerm: string): Promise<ApiResponse<SearchTestRow[]>> {
    try {
      type Row = Omit<SearchTestRow, "collection_routes">;
      if (searchFilters(searchTerm).length === 0)
        return { data: [], error: null };
      const listed = () =>
        supabase
          .from("provider_tests")
          .select(
            "id, test_name, provider_id, category, canonical_category, description, biomarkers_list, biomarker_count, price, url, url_verified, image_url, sample_type, measurement_type, turnaround_days_text, home_kit_available, clinic_visit_available, is_addon, purchase_notes, source_section_label",
          )
          .eq("is_active", true)
          .order("price", { ascending: true })
          .order("id", { ascending: true });
      // The words in a test's own text: where a word starts, and inside words
      // only when that finds nothing.
      const byText = async (): Promise<Row[]> => {
        for (const filter of searchFilters(searchTerm)) {
          const rows = await allRows<Row>((from, to) =>
            listed().or(filter).range(from, to),
          );
          if (rows.length > 0) return rows;
        }
        return [];
      };
      // With the tests that measure a biomarker of that name.
      const rows = await withTestsNamingBiomarker(searchTerm, byText(), (ids) =>
        listed().in("id", ids),
      );
      return { data: await priceRows(rows), error: null };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }
}

export const testsApi = new TestsApi();
