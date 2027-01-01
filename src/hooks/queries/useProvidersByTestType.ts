import { displayTurnaround } from "@/lib/resolve-test-fields";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isSafeCategorySlug } from "@/lib/category-slug";
import type { PricedTest } from "@/lib/collection-routes";
import { priceRows, type ViewPricingFields } from "@/lib/viewPricing";
import { categoryListingFilter } from "@/constants/categories";

/** The columns read below. */
interface ListedRow {
  id: string;
  test_name: string;
  provider_id: string;
  original_price?: number | null;
  biomarker_count: number | null;
  sample_type: string | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
  url: string | null;
  url_verified: boolean | null;
  category: string | null;
  is_addon: boolean | null;
  turnaround_days_text: string | null;
}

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
  url?: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  urlVerified?: boolean | null;
  category?: string;
}

/** A listed row as the grouped table holds it. */
export const toProviderTestRow = (
  row: ListedRow & ViewPricingFields,
): ProviderTestRow => ({
  id: row.id,
  testName: row.test_name,
  provider: row.provider_id,
  price: row.price,
  collection_routes: row.collection_routes,
  is_addon: row.is_addon,
  originalPrice: row.original_price || undefined,
  turnaround: displayTurnaround(row.turnaround_days_text) ?? undefined,
  biomarkerCount: row.biomarker_count || undefined,
  countLabel: row.count_label,
  sampleType: row.sample_type || undefined,
  homeKitAvailable: row.home_kit_available || false,
  clinicVisitAvailable: row.clinic_visit_available || false,
  url: row.url || undefined,
  urlVerified: row.url_verified ?? null,
  category: row.category || undefined,
});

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
        "id, test_name, provider_id, price, original_price, biomarker_count, sample_type, home_kit_available, clinic_visit_available, url, url_verified, category, is_addon, turnaround_days_text",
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

    return (await priceRows(data)).map(toProviderTestRow);
  },
  enabled: enabled && !!category,
  staleTime: 5 * 60 * 1000,
});

export const useProvidersByCategory = (category: string, enabled = true) =>
  useQuery(providersByCategoryQueryOptions(category, enabled));
