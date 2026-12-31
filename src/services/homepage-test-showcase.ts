import { publicCatalogueRead } from "./public-catalogue-memo";
import { supabase } from "@/integrations/supabase/client";
import { getProviderName } from "@/constants/providers";
import { priceRows } from "@/lib/viewPricing";
import { withoutSoldOut } from "@/services/sold-out-tests";
import {
  HOMEPAGE_PROVIDER_IDS,
  selectHomepageProviderTests,
} from "@/lib/homepage-provider-selection";

const SHOWCASE_COLUMNS =
  "id, provider_id, provider_name, test_name, price, clinical_review_type, biomarker_count, category_primary, sample_type, collection_method, turnaround_days_text, url, url_verified, image_url, is_addon, is_popular, popularity_rank, home_kit_available, clinic_visit_available";

export async function getHomepageShowcaseTests() {
  return publicCatalogueRead(
    "homepage-provider-showcase-routes",
    async () => {
      // Fetch a bounded pool per provider, so global ranks cannot crowd out a provider.
      const pools = await Promise.all(
        HOMEPAGE_PROVIDER_IDS.map(async (providerId) => {
          const { data, error } = await supabase
            .from("unified_provider_tests")
            .select(SHOWCASE_COLUMNS)
            .eq("provider_id", providerId)
            .eq("is_addon", false)
            .gt("price", 0)
            .not("url", "is", null)
            .not("test_name", "ilike", "%appointment%")
            .not("test_name", "ilike", "%consultation%")
            .order("is_popular", { ascending: false, nullsFirst: false })
            .order("popularity_rank", { ascending: true, nullsFirst: false })
            .order("test_name", { ascending: true })
            .limit(12);
          if (error) throw error;
          return data ?? [];
        }),
      );
      const candidates = pools.flat().flatMap((test) => {
        if (!test.id || !test.provider_id || !test.test_name) return [];
        return [
          {
            ...test,
            id: test.id,
            provider_id: test.provider_id,
            test_name: test.test_name,
          },
        ];
      });
      // A test nobody can buy today takes no place on the home page.
      const shown = await priceRows(
        selectHomepageProviderTests(await withoutSoldOut(candidates), 27),
      );
      return shown.map((test) => ({
        ...test,
        provider_name: getProviderName(test.provider_id),
        category: test.category_primary,
        canonical_category: test.category_primary,
      }));
    },
    { shared: true },
  );
}

export type HomepageShowcaseTest = Awaited<
  ReturnType<typeof getHomepageShowcaseTests>
>[number];

export const homepageShowcaseQueryOptions = {
  queryKey: ["homepage-provider-showcase", "all-providers"] as const,
  queryFn: getHomepageShowcaseTests,
  staleTime: 10 * 60 * 1000,
};
