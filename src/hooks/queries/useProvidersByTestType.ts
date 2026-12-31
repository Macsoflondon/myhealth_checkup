import { sanitiseTurnaroundText } from "@/lib/resolve-test-fields";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isSafeCategorySlug } from "@/lib/category-slug";
import type { PricedTest } from "@/lib/collection-routes";
import { priceRows } from "@/lib/viewPricing";
import { categoryListingFilter } from "@/constants/categories";

export interface ProviderTestRow extends PricedTest {
  id: string;
  testName: string;
  provider: string;
  originalPrice?: number;
  /** The listing's own words about its results. Undefined when it gives none. */
  turnaround?: string;
  biomarkerCount?: number;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  countLabel?: string | null;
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
        "id, test_name, provider_id, price, original_price, biomarker_count, sample_type, home_kit_available, clinic_visit_available, gp_consultation_included, url, url_verified, description, category, is_addon, turnaround_days_text, turnaround_raw",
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

    return (await priceRows(data)).map((row) => ({
      id: row.id,
      testName: row.test_name,
      provider: row.provider_id,
      price: row.price,
      collection_routes: row.collection_routes,
      is_addon: row.is_addon,
      originalPrice: row.original_price || undefined,
      turnaround:
        sanitiseTurnaroundText(row.turnaround_days_text) ??
        sanitiseTurnaroundText(row.turnaround_raw) ??
        undefined,
      biomarkerCount: row.biomarker_count || undefined,
      countLabel: row.count_label,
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
