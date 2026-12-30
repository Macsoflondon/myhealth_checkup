/**
 * React Query hooks for Tests API
 */

import { useQuery } from "@tanstack/react-query";
import { testsApi } from "@/api";
import { logger } from "@/lib/logger";

const testsQueryKeys = {
  all: ["tests"] as const,
  active: () => ["tests", "active"] as const,
  byCategory: (category: string) => ["tests", "category", category] as const,
  search: (query: string) => ["tests", "search", query] as const,
  popular: (limit: number) => ["tests", "popular", limit] as const,
};

export function useSearchTestsQuery(
  query: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: testsQueryKeys.search(query),
    queryFn: async () => {
      const { data, error } = await testsApi.searchTests(query);
      if (error) {
        logger.error(`Error searching tests for "${query}":`, error);
        throw error;
      }
      return data || [];
    },
    enabled: options?.enabled !== false && query.length >= 2,
    staleTime: 5 * 60 * 1000, // 5 minutes — search results
  });
}
