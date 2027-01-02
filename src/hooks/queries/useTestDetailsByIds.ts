/**
 * Fetches the heavy prose fields (provider description and biomarker list)
 * for a small set of tests that are actually rendered.
 *
 * Pool queries deliberately omit these columns — a few hundred provider
 * descriptions is close to a megabyte of payload for a handful of visible
 * cards.
 */

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { baseTestId } from "@/lib/collectionVariants";
import { isUuid } from "@/lib/is-uuid";
import { publicCatalogueRead } from "@/services/public-catalogue-memo";

/** Hand-picked comparisons hold at most five tests; only listing-sized sets are memoised. */
const MEMO_MIN_IDS = 6;
/** Ids in one request. All of them in one address can be refused as too long. */
const IDS_PER_READ = 200;
const NO_DETAILS: TestDetailsMap = {};

interface TestDetails {
  description: string | null;
  biomarkersList: unknown;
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
        const batches: string[][] = [];
        for (let i = 0; i < sortedIds.length; i += IDS_PER_READ)
          batches.push(sortedIds.slice(i, i + IDS_PER_READ));
        const rows = await Promise.all(
          batches.map(async (batch) => {
            const { data, error } = await supabase
              .from("provider_tests")
              .select("id, description, biomarkers_list")
              .in("id", batch);
            if (error) throw error;
            return data ?? [];
          }),
        );

        const map: TestDetailsMap = {};
        for (const row of rows.flat()) {
          map[row.id] = {
            description:
              typeof row.description === "string" ? row.description : null,
            biomarkersList: row.biomarkers_list ?? null,
          };
        }
        return map;
      };

      // Public catalogue prose: on the server a listing's details are read
      // once per five minutes, not once per request. A failed read throws, so
      // React Query tries again. It once answered an empty map, which was kept
      // for half an hour as if no test had a description.
      return sortedIds.length >= MEMO_MIN_IDS
        ? publicCatalogueRead(`test-details:${sortedIds.join(",")}`, load, {
            shared: true,
          })
        : load();
    },
  };
}

export function useTestDetailsByIds(ids: readonly string[]): TestDetailsMap {
  // "Show more" asks for a longer list. The cards on screen keep their details
  // while it loads: the map is by id, so none can land on another card.
  return (
    useQuery({
      ...testDetailsQueryOptions(ids),
      placeholderData: keepPreviousData,
    }).data ?? NO_DETAILS
  );
}
