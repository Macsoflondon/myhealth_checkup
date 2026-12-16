/**
 * Fetches the heavy prose fields (provider description, biomarker list,
 * collection options) for a small set of tests that are actually rendered.
 *
 * Pool queries deliberately omit these columns — a few hundred provider
 * descriptions is close to a megabyte of payload for a handful of visible
 * cards.
 */

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import { baseTestId } from "@/lib/collectionVariants";
import { isUuid } from "@/lib/is-uuid";
import { publicCatalogueRead } from "@/services/public-catalogue-memo";

/** Hand-picked comparisons hold at most five tests; only listing-sized sets are memoised. */
const MEMO_MIN_IDS = 6;
const NO_DETAILS: TestDetailsMap = {};

export interface TestDetails {
  description: string | null;
  biomarkersList: unknown;
  collectionOptions: unknown;
}

export type TestDetailsMap = Record<string, TestDetails>;

export function testDetailsQueryOptions(ids: readonly string[]) {
  const sortedIds = [
    ...new Set(ids.filter(Boolean).map(baseTestId).filter(isUuid)),
  ].sort();

  return {
    queryKey: ["test-details", sortedIds],
    enabled: sortedIds.length > 0,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    queryFn: async (): Promise<TestDetailsMap> => {
      if (sortedIds.length === 0) return {};

      const load = async (): Promise<TestDetailsMap> => {
        const { data: rows, error } = await supabase
          .from("provider_tests")
          .select("id, description, biomarkers_list, collection_options")
          .in("id", sortedIds);
        if (error) throw error;

        const map: TestDetailsMap = {};
        for (const row of rows ?? []) {
          map[row.id] = {
            description:
              typeof row.description === "string" ? row.description : null,
            biomarkersList: row.biomarkers_list ?? null,
            collectionOptions: row.collection_options ?? null,
          };
        }
        return map;
      };

      try {
        // Public catalogue prose: on the server a listing's details are read
        // once per five minutes, not once per request. A failure is not cached.
        return sortedIds.length >= MEMO_MIN_IDS
          ? await publicCatalogueRead(
              `test-details:${sortedIds.join(",")}`,
              load,
              { shared: true },
            )
          : await load();
      } catch (error) {
        logger.error("Error fetching test details:", error);
        return {};
      }
    },
  };
}

export function useTestDetailsByIds(ids: readonly string[]): TestDetailsMap {
  return useQuery(testDetailsQueryOptions(ids)).data ?? NO_DETAILS;
}
