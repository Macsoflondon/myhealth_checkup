import type { SearchTestRow } from "@/lib/universalTestAdapter";
import { priceRows } from "@/lib/viewPricing";
import { ApiResponse } from "./base";
import { supabase } from "@/integrations/supabase/client";

export interface Test {
  id: string;
  test_name: string;
  category: string;
  subcategory?: string;
  description: string;
  detailed_description?: string;
  test_code?: string;
  biomarkers: unknown;
  sample_type?: string;
  fasting_required?: boolean;
  typical_turnaround_days?: number;
  preparation_instructions?: string;
  clinical_significance?: string;
  who_should_take?: string;
  popularity_score?: number;
  /** provider_tests.url (provider booking page); set by searchTests. */
  url?: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProviderTest {
  id: string;
  provider_id: string;
  provider_test_id: string;
  provider_test_name: string;
  test_master_id: string;
  current_price?: number;
  original_price?: number;
  discount_percentage?: number;
  turnaround_time_days?: number;
  sample_collection_method?: string;
  availability_status: string;
  provider_url?: string;
  accreditations?: string[];
  last_scraped_at?: string;
  created_at: string;
  updated_at: string;
}

const TEST_COLUMNS =
  "id, test_name, category, subcategory, description, detailed_description, test_code, biomarkers, sample_type, fasting_required, typical_turnaround_days, preparation_instructions, clinical_significance, who_should_take, popularity_score, is_active, created_at, updated_at";

const PROVIDER_TEST_COLUMNS =
  "id, provider_id, provider_test_id, provider_test_name, test_master_id, current_price, original_price, discount_percentage, turnaround_time_days, sample_collection_method, availability_status, provider_url, accreditations, last_scraped_at, created_at, updated_at";

class TestsApi {
  /**
   * Get all active tests
   */
  async getActiveTests(): Promise<ApiResponse<Test[]>> {
    try {
      const { data, error } = await supabase
        .from("tests_master")
        .select(TEST_COLUMNS)
        .eq("is_active", true);

      return { data: data as Test[], error };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }

  /**
   * Get tests by category
   */
  async getTestsByCategory(category: string): Promise<ApiResponse<Test[]>> {
    try {
      const { data, error } = await supabase
        .from("tests_master")
        .select(TEST_COLUMNS)
        .eq("category", category)
        .eq("is_active", true);

      return { data: data as Test[], error };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }

  /**
   * Search active provider_tests across name / description / category /
   * canonical_category / biomarkers. Prices and collection routes come from
   * unified_provider_tests.
   */
  async searchTests(searchTerm: string): Promise<ApiResponse<SearchTestRow[]>> {
    try {
      const safe = searchTerm.replace(/[(),]/g, " ").trim();
      const { data, error } = await supabase
        .from("provider_tests")
        .select(
          "id, test_name, provider_id, category, canonical_category, description, biomarkers_list, biomarker_count, price, url, url_verified, image_url, sample_type, turnaround_days_text, home_kit_available, clinic_visit_available, is_addon, purchase_notes, source_section_label",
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

  /**
   * Get provider tests for a specific test
   */
  async getProviderTests(
    testMasterId: string,
  ): Promise<ApiResponse<ProviderTest[]>> {
    try {
      const { data, error } = await supabase
        .from("provider_test_mapping")
        .select(PROVIDER_TEST_COLUMNS)
        .eq("test_master_id", testMasterId)
        .eq("availability_status", "available");

      return { data: data as ProviderTest[], error };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }

  /**
   * Get all provider tests with filters
   */
  async getAllProviderTests(
    category?: string,
    providers?: string[],
  ): Promise<ApiResponse<ProviderTest[]>> {
    try {
      let query = supabase
        .from("provider_test_mapping")
        .select(PROVIDER_TEST_COLUMNS)
        .eq("availability_status", "available");

      if (providers && providers.length > 0 && !providers.includes("all")) {
        query = query.in("provider_id", providers);
      }

      const { data, error } = await query;

      return { data: data as ProviderTest[], error };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }

  /**
   * Get popular tests
   */
  async getPopularTests(limit: number = 10): Promise<ApiResponse<Test[]>> {
    try {
      const { data, error } = await supabase
        .from("tests_master")
        .select(TEST_COLUMNS)
        .eq("is_active", true)
        .order("popularity_score", { ascending: false })
        .limit(limit);

      return { data: data as Test[], error };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  }
}

export const testsApi = new TestsApi();
