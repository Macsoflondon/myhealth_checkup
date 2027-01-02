import type { RouteOffer } from "@/lib/collection-routes";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { loadViewPricing, mergeActiveRows } from "@/lib/viewPricing";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";
import { supabase } from "@/integrations/supabase/client";

const PROVIDER_BASE_URLS: Record<string, string> = {
  "lola-health": "https://lolahealth.com",
  "london-medical-laboratory": "https://www.londonmedicallaboratory.com",
};

const hasAbsoluteImageUrl = (url?: string | null) =>
  !!url && /^https?:\/\//i.test(url);

const normalizeProviderAssetUrl = (
  url: string | null | undefined,
  providerId: string,
  pageUrl?: string | null,
) => {
  if (!url) return null;
  if (hasAbsoluteImageUrl(url)) return url;
  if (url.startsWith("//")) return `https:${url}`;
  if (!url.startsWith("/")) return null;

  const baseUrl = pageUrl ?? PROVIDER_BASE_URLS[providerId];
  if (!baseUrl) return null;

  try {
    return new URL(url, baseUrl).toString();
  } catch {
    return null;
  }
};

/**
 * A card shows what the database holds. The only change made here is to turn
 * a relative image path into a full address. Prices come from
 * unified_provider_tests alone (loadViewPricing), and names and descriptions
 * from the price sync: nothing is read from a provider's page for a visitor.
 */
function normalizeTestRecord(test: PopularTest): PopularTest {
  const normalizedImage = normalizeProviderAssetUrl(
    test.image_url,
    test.provider_id,
    test.url,
  );
  return normalizedImage && normalizedImage !== test.image_url
    ? { ...test, image_url: normalizedImage }
    : test;
}

export interface PopularTest {
  id: string;
  test_name: string;
  provider_id: string;
  provider_name: string;
  price: number | null;
  biomarker_count: number | null;
  count_label?: string | null;
  category: string | null;
  turnaround_time: string;
  sample_type: string;
  url: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  popularity_rank?: number;
  markers?: string[];
  /** The provider's words. Undefined until they are read, null when none. */
  description?: string | null;
  image_url?: string;
  turnaround_days_text?: string;
  /** Every route with its own whole price, cheapest first. */
  collection_routes: readonly RouteOffer[];
  is_popular?: boolean;
  is_addon?: boolean;
  in_stock?: boolean | null;
  collection_method?: string;
  measurement_type?: string;
}

const providerDisplayNames: Record<string, string> = {
  randox: "Randox Health",
  medichecks: "Medichecks",
  "lola-health": "Lola Health",
  "goodbody-clinic": "Goodbody Clinic",
  "london-medical-laboratory": "London Medical Laboratory",
  "london-health-company": "London Health Company",
  "medical-diagnosis": "Medical Diagnosis",
  clinilabs: "Clinilabs",
  "sports-blood-tests": "EDGE",
};

/** Extract clean biomarker names from the biomarkers_list JSON field */
function parseMarkers(raw: unknown): string[] {
  // Headers and page text a price sync once stored. Never by length: the
  // listed tests hold 33 names of 50 characters or more.
  return normalizeBiomarkers(raw)
    .filter((m) => !/^\d+\s*Biomarkers/i.test(m))
    .filter((m) => !/cholesterol levels|ensure that|dedicated home/i.test(m));
}

const POOL_COLUMNS =
  "id, test_name, provider_id, price, category, sample_type, collection_method, measurement_type, url, url_verified, biomarker_count, popularity_rank, biomarkers_list, description, image_url, turnaround_days_text, is_popular, is_addon, in_stock";

/**
 * The tests providers list among their best sellers first, by rank, then other
 * listed tests. A read that fails is an error, so the page can say so: until
 * 31/12/2026 it showed the dearest tests in the catalogue as the popular ones.
 */
export const popularTestsQueryOptions = (
  queryClient: QueryClient,
  limit: number = 10,
) => {
  return {
    queryKey: ["popular-tests-database", limit],
    queryFn: async (): Promise<PopularTest[]> => {
      const { data, error } = await supabase
        .from("provider_tests")
        .select(POOL_COLUMNS)
        .eq("is_active", true)
        // Nobody can buy an add-on on its own. Three of Lola Health's stood
        // among the 24 "most popular tests" until 01/01/2027.
        .not("is_addon", "is", true)
        .not("price", "is", null)
        .not("url", "is", null)
        .order("is_popular", { ascending: false, nullsFirst: false })
        .order("popularity_rank", { ascending: true, nullsFirst: false })
        // Two providers can hold the same rank, and most tests hold none.
        .order("id")
        .limit(limit);
      if (error) throw error;

      // Price fields come only from unified_provider_tests.
      const priced = mergeActiveRows(
        data,
        await loadViewPricing(
          queryClient,
          data.map((r) => r.id),
        ),
      );

      const mappedTests = priced.map((test) => ({
        id: test.id,
        test_name: test.test_name,
        provider_id: test.provider_id,
        provider_name:
          providerDisplayNames[test.provider_id] || test.provider_id,
        price: test.price ?? null,
        biomarker_count: test.biomarker_count ?? null,
        count_label: test.count_label,
        category: test.category ?? null,
        turnaround_time: test.turnaround_days_text || "",
        sample_type: test.sample_type || "",
        collection_method: test.collection_method || undefined,
        measurement_type: test.measurement_type || undefined,
        url: test.url || "",
        url_verified: test.url_verified ?? null,
        popularity_rank: test.popularity_rank || undefined,
        markers: parseMarkers(test.biomarkers_list),
        description: test.description || null,
        image_url: test.image_url || undefined,
        turnaround_days_text: test.turnaround_days_text || undefined,
        collection_routes: test.collection_routes,
        is_popular: test.is_popular ?? undefined,
        is_addon: test.is_addon ?? undefined,
        in_stock: test.in_stock ?? null,
      }));

      return mappedTests.map(normalizeTestRecord);
    },
    staleTime: 60 * 60 * 1000, // 1h: prices change with the six-hourly sync
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  };
};

export const usePopularTestsFromDatabase = (limit = 10) =>
  useQuery(popularTestsQueryOptions(useQueryClient(), limit));
