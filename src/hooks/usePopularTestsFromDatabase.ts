import type { RouteOffer } from "@/lib/collection-routes";
/* eslint-disable @typescript-eslint/no-explicit-any -- TODO: type properly; inherited from upstream merge 2026-07-10 */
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

/**
 * Fetches the most popular tests from all providers
 * Prioritizes tests marked as is_popular=true, ordered by popularity_rank
 * Falls back to price-based ordering if no popular tests are marked yet
 */
/** Columns needed to rank and render a card, minus the heavy prose fields. */
const LEAN_POOL_COLUMNS =
  "id, test_name, provider_id, price, category, sample_type, collection_method, measurement_type, url, url_verified, biomarker_count, popularity_rank, image_url, turnaround_days_text, is_popular, is_addon, in_stock";

const FULL_POOL_COLUMNS =
  "id, test_name, provider_id, price, category, sample_type, collection_method, measurement_type, url, url_verified, biomarker_count, popularity_rank, biomarkers_list, description, image_url, turnaround_days_text, is_popular, is_addon, in_stock";

interface PoolRow {
  id: string;
  test_name: string;
  provider_id: string;
  price: number | null;
  category: string | null;
  sample_type: string | null;
  collection_method: string | null;
  measurement_type: string | null;
  url: string | null;
  url_verified?: boolean | null;
  biomarker_count: number | null;
  popularity_rank: number | null;
  biomarkers_list?: unknown;
  description?: string | null;
  image_url: string | null;
  turnaround_days_text: string | null;
  is_popular: boolean | null;
  is_addon: boolean | null;
  in_stock?: boolean | null;
}

interface PopularTestsOptions {
  /**
   * Omit the description and biomarker list from the pool query. Large pools (hundreds of rows) only need these for the handful of
   * rows actually rendered, and the prose fields dominate the payload.
   */
  lean?: boolean;
}

export const popularTestsQueryOptions = (
  queryClient: QueryClient,
  limit: number = 10,
  options: PopularTestsOptions = {},
) => {
  const lean = options.lean === true;
  return {
    queryKey: ["popular-tests-database", limit, lean],
    queryFn: async (): Promise<PopularTest[]> => {
      // Pull a wide pool of valid provider rows: must have a URL.
      // Prioritise is_popular + popularity_rank, then backfill with everything else.
      const { data: rawPopularData, error: popularError } = await supabase
        .from("provider_tests")
        .select(lean ? LEAN_POOL_COLUMNS : FULL_POOL_COLUMNS)
        .eq("is_active", true)
        .not("price", "is", null)
        .not("url", "is", null)
        .order("is_popular", { ascending: false, nullsFirst: false })
        .order("popularity_rank", { ascending: true, nullsFirst: false })
        .limit(limit);

      // The column list is chosen at runtime, so PostgREST's literal-select
      // inference can't type the rows; narrow to the known pool row shape.
      const poolRows = rawPopularData as unknown as PoolRow[] | null;
      // Price fields come only from unified_provider_tests.
      const popularData = poolRows
        ? mergeActiveRows(
            poolRows,
            await loadViewPricing(
              queryClient,
              poolRows.map((r) => r.id),
            ),
          )
        : null;

      if (!popularError && popularData && popularData.length > 0) {
        const mappedTests = popularData.map((test) => ({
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
          collection_method: (test as any).collection_method || undefined,
          measurement_type: (test as any).measurement_type || undefined,
          url: test.url || "",
          url_verified: (test as any).url_verified ?? null,
          popularity_rank: test.popularity_rank || undefined,
          markers: parseMarkers(test.biomarkers_list),
          description: test.description || (lean ? undefined : null),
          image_url: (test as any).image_url || undefined,
          turnaround_days_text: (test as any).turnaround_days_text || undefined,
          collection_routes: test.collection_routes,
          is_popular: (test as any).is_popular ?? undefined,
          is_addon: test.is_addon ?? undefined,
          in_stock: test.in_stock ?? null,
        }));

        return mappedTests.map(normalizeTestRecord);
      }

      // Fallback: Get diverse tests from all providers based on price
      const { data, error } = await supabase
        .from("provider_tests")
        .select(
          "id, test_name, provider_id, price, category, sample_type, collection_method, measurement_type, url, url_verified, image_url, biomarker_count, biomarkers_list, description, turnaround_days_text",
        )
        .eq("is_active", true)
        .not("price", "is", null)
        .order("price", { ascending: false })
        .limit(50);

      if (error) {
        console.error("Error fetching popular tests:", error);
        throw error;
      }

      if (!data || data.length === 0) {
        return [];
      }
      const pricedFallback = mergeActiveRows(
        data,
        await loadViewPricing(
          queryClient,
          data.map((r) => r.id),
        ),
      );

      // Ensure variety across providers - max 2 tests per provider
      const providerCounts: Record<string, number> = {};
      const diverseTests: PopularTest[] = [];

      for (const test of pricedFallback) {
        const providerId = test.provider_id;
        const currentCount = providerCounts[providerId] || 0;

        if (currentCount < 2 && diverseTests.length < limit) {
          providerCounts[providerId] = currentCount + 1;
          diverseTests.push({
            id: test.id,
            test_name: test.test_name,
            provider_id: test.provider_id,
            provider_name: providerDisplayNames[providerId] || providerId,
            price: test.price ?? null,
            collection_routes: test.collection_routes,
            biomarker_count: test.biomarker_count ?? null,
            count_label: test.count_label,
            category: test.category ?? null,
            turnaround_time: test.turnaround_days_text || "",
            sample_type: test.sample_type || "",
            collection_method: (test as any).collection_method || undefined,
            measurement_type: (test as any).measurement_type || undefined,
            url: test.url || "",
            url_verified: (test as any).url_verified ?? null,
            markers: parseMarkers(test.biomarkers_list),
            description: test.description || (lean ? undefined : null),
            image_url: test.image_url ?? undefined,
          });
        }
      }

      return diverseTests.map(normalizeTestRecord);
    },
    staleTime: 60 * 60 * 1000, // 1h: prices change with the six-hourly sync
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  };
};

/**
 * Get popular tests for navigation menu dropdown
 * Prioritizes tests marked as is_popular=true
 */
export const usePopularTestsFromDatabase = (
  limit = 10,
  options: PopularTestsOptions = {},
) => useQuery(popularTestsQueryOptions(useQueryClient(), limit, options));
