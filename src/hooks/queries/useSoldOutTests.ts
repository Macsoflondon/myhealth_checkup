import { useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { baseTestId } from "@/lib/collectionVariants";
import { fetchSoldOutTestIds } from "@/services/sold-out-tests";

/**
 * The one read of which listed tests are sold out. The root route prefetches
 * it, so the server-rendered page marks the same tests as the hydrated one.
 */
export const soldOutTestsQuery = queryOptions({
  queryKey: ["sold-out-tests"] as const,
  queryFn: fetchSoldOutTestIds,
  staleTime: 5 * 60 * 1000,
});

/**
 * Cards, tables and the test page ask here whether a test is sold out. While
 * the list is loading, or when the read failed, no test is treated as sold
 * out: stock that is not known changes nothing.
 */
export function useSoldOutTests(): {
  isSoldOut: (testId: string | null | undefined) => boolean;
} {
  const { data } = useQuery(soldOutTestsQuery);
  return useMemo(() => {
    const ids = new Set(data ?? []);
    return {
      isSoldOut: (testId) => !!testId && ids.has(baseTestId(testId)),
    };
  }, [data]);
}
