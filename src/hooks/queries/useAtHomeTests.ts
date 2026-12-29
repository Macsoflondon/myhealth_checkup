import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { RouteOffer } from "@/lib/collection-routes";
import { loadViewPricing, mergeActiveRows } from "@/lib/viewPricing";
import { supabase } from "@/integrations/supabase/client";
import { isJunkTestName } from "@/utils/is-junk-test-name";
import { publicCatalogueRead } from "@/services/public-catalogue-memo";

export interface AtHomeTest {
  id: string;
  provider_id: string;
  test_name: string;
  category: string;
  canonical_category: string | null;
  price: number | null;
  sample_type: string | null;
  turnaround_days_text: string | null;
  biomarker_count: number | null;
  biomarkers_list: { value: string }[] | null;
  description: string | null;
  who_should_test: string | null;
  symptoms: string[] | null;
  conditions: string[] | null;
  url: string | null;
  image_url: string | null;
  home_kit_available: boolean;
  clinic_visit_available: boolean;
  is_popular: boolean;
  is_addon: boolean;
  /** Every route with its own whole price, cheapest first. */
  collection_routes: RouteOffer[];
  url_verified: boolean | null;
}

export const atHomeTestsQueryOptions = (
  queryClient: QueryClient,
  category?: string,
  search?: string,
) => ({
  queryKey: ["at-home-tests", category, search],
  queryFn: () =>
    publicCatalogueRead(
      JSON.stringify(["at-home-routes", category, search]),
      async () => {
        let query = supabase
          .from("provider_tests")
          .select(
            `
          id, provider_id, test_name, category, canonical_category, price, sample_type,
          turnaround_days_text, biomarker_count, biomarkers_list,
          description, who_should_test, symptoms, conditions, url, image_url,
          home_kit_available, clinic_visit_available, is_popular, is_addon, url_verified
        `,
          )
          .eq("is_active", true)
          .eq("home_kit_available", true)
          .eq("is_addon", false)
          .not("price", "is", null)
          .gt("price", 0)
          .order("is_popular", { ascending: false })
          .order("test_name", { ascending: true });

        if (category && category !== "All") {
          query = query.eq("category", category);
        }

        if (search && search.trim()) {
          query = query.or(
            `test_name.ilike.%${search.trim()}%,description.ilike.%${search.trim()}%`,
          );
        }

        const { data, error } = await query;
        if (error) throw error;
        const raw = (data || []) as unknown as AtHomeTest[];
        const rows: AtHomeTest[] = mergeActiveRows(
          raw,
          await loadViewPricing(
            queryClient,
            raw.map((r) => r.id),
          ),
        );
        // Only self-collected home kits belong on this page.
        return rows.filter(
          (row) =>
            !isJunkTestName(row.test_name) &&
            row.collection_routes.some((offer) => offer.route === "home_kit"),
        );
      },
    ),
  staleTime: 5 * 60 * 1000,
});

export const useAtHomeTests = (category?: string, search?: string) =>
  useQuery(atHomeTestsQueryOptions(useQueryClient(), category, search));

export const useAtHomeCategories = () => {
  return useQuery({
    queryKey: ["at-home-categories"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_tests")
        .select("category")
        .eq("is_active", true)
        .eq("home_kit_available", true)
        .eq("is_addon", false)
        .not("price", "is", null)
        .gt("price", 0);
      if (error) throw error;
      const cats = Array.from(
        new Set((data || []).map((r) => r.category).filter(Boolean)),
      ).sort();
      return ["All", ...cats];
    },
    staleTime: 10 * 60 * 1000,
  });
};
