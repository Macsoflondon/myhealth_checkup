import { useEffect, useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import type { Cursor, Page } from "@/api/supabase/older-rows";

/**
 * A list read newest first, one page at a time, with every page so far in one
 * array. The newest page is read again each minute until older ones are open:
 * new rows would then move the list under the reader.
 */
export function usePagedRead<Row>(
  queryKey: readonly unknown[],
  read: (before: Cursor | null) => Promise<Page<Row>>,
) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => read(pageParam),
    initialPageParam: null as Cursor | null,
    getNextPageParam: (last) => last.next,
    select: ({ pages }) => ({
      total: pages[0]?.total ?? 0,
      rows: pages.flatMap((page) => page.rows),
    }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: ({ state }) =>
      (state.data?.pages.length ?? 1) > 1 ? false : 60_000,
  });
  return {
    query,
    hasOlder: query.hasNextPage,
    loadingOlder: query.isFetchingNextPage,
    loadOlder: () => void query.fetchNextPage(),
  };
}

/** The text once the typing has stopped, so a search asks once for a word. */
export function useSettled(value: string, wait = 400): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), wait);
    return () => clearTimeout(timer);
  }, [value, wait]);
  return settled;
}
