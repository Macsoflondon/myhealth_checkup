import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isSafeCategorySlug } from "@/lib/category-slug";
import { categoryListingFilter } from "@/constants/categories";

export interface ProviderTestRow {
  id: string;
  testName: string;
  provider: string;
  price: number;
  originalPrice?: number;
  turnaroundDays?: number;
  biomarkerCount?: number;
  sampleType?: string;
  homeKitAvailable: boolean;
  clinicVisitAvailable: boolean;
  gpReviewIncluded: boolean;
  url?: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  urlVerified?: boolean | null;
  description?: string;
  category?: string;
}

interface UseProvidersByTestTypeOptions {
  testType: string;
  category?: string;
  enabled?: boolean;
}

export const useProvidersByTestType = ({
  testType,
  category,
  enabled = true,
}: UseProvidersByTestTypeOptions) => {
  return useQuery({
    queryKey: ["providers-by-test-type", testType, category],
    queryFn: async (): Promise<ProviderTestRow[]> => {
      // A category that is not a plain slug matches nothing, like an unknown one.
      if (category && !isSafeCategorySlug(category)) return [];
      // Search for similar tests across all providers
      let query = supabase
        .from("provider_tests")
        .select(
          "id, test_name, provider_id, price, original_price, biomarker_count, sample_type, home_kit_available, clinic_visit_available, gp_consultation_included, url, url_verified, description, category",
        )
        .eq("is_active", true)
        .order("price", { ascending: true });

      // Search by test name similarity
      if (testType) {
        // Use ilike for partial matching
        query = query.ilike("test_name", `%${testType}%`);
      }

      // Optionally filter by category
      if (category) {
        const categorySpaced = category.replace(/-/g, " ");
        query = query.or(
          `canonical_category.ilike.%${category}%,category.ilike.%${categorySpaced}%`,
        );
      }

      const { data, error } = await query;

      if (error) {
        console.error("Error fetching providers by test type:", error);
        throw error;
      }

      if (!data || data.length === 0) {
        return [];
      }

      // Transform database results to ProviderTestRow format
      return data.map((row) => ({
        id: row.id,
        testName: row.test_name,
        provider: row.provider_id,
        price: row.price || 0,
        originalPrice: row.original_price || undefined,
        turnaroundDays: undefined, // Not in current schema
        biomarkerCount: row.biomarker_count || undefined,
        sampleType: row.sample_type || undefined,
        homeKitAvailable: row.home_kit_available || false,
        clinicVisitAvailable: row.clinic_visit_available || false,
        gpReviewIncluded: row.gp_consultation_included || false,
        url: row.url || undefined,
        urlVerified: row.url_verified ?? null,
        description: row.description || undefined,
        category: row.category || undefined,
      }));
    },
    enabled: enabled && !!testType,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
};

// Hook to get all providers for a specific category
export const providersByCategoryQueryOptions = (
  category: string,
  enabled = true,
) => ({
  queryKey: ["providers-by-category", category],
  queryFn: async (): Promise<ProviderTestRow[]> => {
    // The category comes from the URL path. Only a slug with a page of its own
    // reaches the filter; anything else matches nothing.
    const listed = isSafeCategorySlug(category)
      ? categoryListingFilter(category)
      : null;
    if (!listed) return [];
    const { data, error } = await supabase
      .from("provider_tests")
      .select(
        "id, test_name, provider_id, price, original_price, biomarker_count, sample_type, home_kit_available, clinic_visit_available, gp_consultation_included, url, url_verified, description, category",
      )
      .eq("is_active", true)
      .or(listed)
      .order("price", { ascending: true });

    if (error) {
      console.error("Error fetching providers by category:", error);
      throw error;
    }

    if (!data || data.length === 0) {
      return [];
    }

    return data.map((row) => ({
      id: row.id,
      testName: row.test_name,
      provider: row.provider_id,
      price: row.price || 0,
      originalPrice: row.original_price || undefined,
      turnaroundDays: undefined,
      biomarkerCount: row.biomarker_count || undefined,
      sampleType: row.sample_type || undefined,
      homeKitAvailable: row.home_kit_available || false,
      clinicVisitAvailable: row.clinic_visit_available || false,
      gpReviewIncluded: row.gp_consultation_included || false,
      url: row.url || undefined,
      urlVerified: row.url_verified ?? null,
      description: row.description || undefined,
      category: row.category || undefined,
    }));
  },
  enabled: enabled && !!category,
  staleTime: 5 * 60 * 1000,
});

export const useProvidersByCategory = (category: string, enabled = true) =>
  useQuery(providersByCategoryQueryOptions(category, enabled));

// Group tests by name to show all providers offering similar tests
export const groupTestsByName = (
  tests: ProviderTestRow[],
): Map<string, ProviderTestRow[]> => {
  const groups = new Map<string, ProviderTestRow[]>();

  tests.forEach((test) => {
    // Normalise test name for grouping
    const normalisedName = test.testName.toLowerCase().trim();

    if (!groups.has(normalisedName)) {
      groups.set(normalisedName, []);
    }
    groups.get(normalisedName)!.push(test);
  });

  return groups;
};
