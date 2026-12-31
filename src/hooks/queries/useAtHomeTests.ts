import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { RouteOffer } from "@/lib/collection-routes";
import { loadViewPricing, mergeActiveRows } from "@/lib/viewPricing";
import { supabase } from "@/integrations/supabase/client";
import { isJunkTestName } from "@/utils/is-junk-test-name";
import { allRows } from "../../../supabase/functions/_shared/all-rows";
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
  count_label?: string | null;
  url: string | null;
  image_url: string | null;
  home_kit_available: boolean;
  clinic_visit_available: boolean;
  is_popular: boolean;
  is_addon: boolean;
  /** Every route with its own whole price, cheapest first. */
  collection_routes: RouteOffer[];
  url_verified: boolean | null;
  in_stock: boolean | null;
}

/**
 * What a card needs to stand in the list. The descriptions and biomarker
 * lists are read apart, for the cards on screen (useTestDetailsByIds): with
 * them the data alone put half a megabyte into the page.
 */
const AT_HOME_COLUMNS =
  "id, provider_id, test_name, category, canonical_category, price, sample_type, turnaround_days_text, biomarker_count, url, image_url, home_kit_available, clinic_visit_available, is_popular, is_addon, url_verified, in_stock";

export const atHomeTestsQueryOptions = (queryClient: QueryClient) => ({
  queryKey: ["at-home-tests"],
  queryFn: () =>
    publicCatalogueRead("at-home-tests-v2", async () => {
      const raw = await allRows<AtHomeTest>((from, to) =>
        supabase
          .from("provider_tests")
          .select(AT_HOME_COLUMNS)
          .eq("is_active", true)
          .eq("home_kit_available", true)
          .eq("is_addon", false)
          .not("price", "is", null)
          .gt("price", 0)
          .order("is_popular", { ascending: false })
          .order("test_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );
      // A card works its price out from the routes. The listing's other fee
      // fields would only add to the page.
      const rows = mergeActiveRows(
        raw,
        await loadViewPricing(
          queryClient,
          raw.map((r) => r.id),
        ),
      ).map(
        ({
          collection_fee_type: _type,
          collection_fee_amount: _amount,
          collection_fee_note: _note,
          total_expected_cost: _total,
          price_checked_at: _checked,
          ...row
        }): AtHomeTest => row,
      );
      // Only self-collected home kits belong on this page.
      return rows.filter(
        (row) =>
          !isJunkTestName(row.test_name) &&
          row.collection_routes.some((offer) => offer.route === "home_kit"),
      );
    }),
  staleTime: 5 * 60 * 1000,
});

export const useAtHomeTests = () =>
  useQuery(atHomeTestsQueryOptions(useQueryClient()));
