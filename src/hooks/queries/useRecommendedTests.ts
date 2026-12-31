/**
 * Hook for fetching recommended/popular tests by category
 */

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { withoutSoldOut } from "@/services/sold-out-tests";
import { TestDataTransformer } from "@/services/transformers/testDataTransformer";
import type { CompareTestData } from "@/services/CompareService";
import { logger } from "@/lib/logger";
import { priceRows } from "@/lib/viewPricing";
import { COMPARE_SELECT } from "@/services/queryBuilders/testQueryBuilder";
import {
  categoryListingFilter,
  excludedNamePattern,
  getNameFilterForSlug,
} from "@/constants/categories";

const recommendedQueryKeys = {
  byCategory: (category: string) => ["recommended", "tests", category] as const,
};

const escapeIlike = (s: string) => s.replace(/[%,()]/g, " ").trim();

const recommendedBaseQuery = () =>
  supabase.from("provider_tests").select(COMPARE_SELECT).eq("is_active", true);

function applyCategoryFilter(
  query: ReturnType<typeof recommendedBaseQuery>,
  category: string,
) {
  if (!category || category === "all") return query;

  const nameFilter = getNameFilterForSlug(category);
  if (nameFilter) {
    if (nameFilter.canonicals?.length) {
      query = query.in("canonical_category", nameFilter.canonicals);
    }
    query = query.or(
      nameFilter.includeNames
        .map((n) => `test_name.ilike.%${escapeIlike(n)}%`)
        .join(","),
    );
    if (nameFilter.excludeNames) {
      for (const ex of nameFilter.excludeNames) {
        query = query.not("test_name", "imatch", excludedNamePattern(ex));
      }
    }
    return query;
  }

  const listed = categoryListingFilter(category);
  if (listed) return query.or(listed);

  const patterns = getCategoryPatterns(category);
  return query.or(patterns.map((p) => `category.ilike.%${p}%`).join(","));
}

/**
 * Fetch recommended tests for a specific category
 */
export function recommendedTestsQueryOptions(
  category: string,
  limit: number = 8,
) {
  return {
    queryKey: recommendedQueryKeys.byCategory(category),
    queryFn: async (): Promise<CompareTestData[]> => {
      try {
        // First try to get popular tests for this category
        const popularQuery = applyCategoryFilter(
          recommendedBaseQuery(),
          category,
        )
          .eq("is_popular", true)
          .order("popularity_rank", { ascending: true, nullsFirst: false })
          .limit(limit);

        const { data: popularRows, error: popularError } = await popularQuery;
        if (popularError) {
          logger.error("Error fetching popular tests:", popularError);
        }
        // A test its provider has sold out is not recommended.
        const popularData = await withoutSoldOut(popularRows ?? []);

        if (popularData.length >= 4) {
          return TestDataTransformer.transformMultiple(
            await priceRows(popularData),
          );
        }

        // Fallback: cheapest matching tests in the category
        const fallbackQuery = applyCategoryFilter(
          recommendedBaseQuery(),
          category,
        )
          .not("price", "is", null)
          .order("price", { ascending: true })
          .limit(limit * 2);

        const { data: fallbackData, error: fallbackError } =
          await fallbackQuery;
        if (fallbackError) {
          logger.error("Error fetching fallback tests:", fallbackError);
          return TestDataTransformer.transformMultiple(
            await priceRows(popularData),
          );
        }

        // The cheapest matching tests fill the gaps.
        const allTests = [
          ...popularData,
          ...(await withoutSoldOut(fallbackData || [])),
        ];
        const uniqueTests = allTests.filter(
          (test, index, self) =>
            self.findIndex((t) => t.id === test.id) === index,
        );

        const providerCount: Record<string, number> = {};
        const diverseTests = uniqueTests.filter((test) => {
          const count = providerCount[test.provider_id] || 0;
          if (count >= 2) return false;
          providerCount[test.provider_id] = count + 1;
          return true;
        });

        return TestDataTransformer.transformMultiple(
          await priceRows(diverseTests.slice(0, limit)),
        );
      } catch (error) {
        logger.error("Error in useRecommendedTests:", error);
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
    enabled: true,
  };
}

export function useRecommendedTests(category: string, limit = 8) {
  return useQuery(recommendedTestsQueryOptions(category, limit));
}

/**
 * Legacy ilike patterns — used only for slugs without canonical mapping.
 */
function getCategoryPatterns(category: string): string[] {
  const normalised = category.toLowerCase().replace(/-/g, " ").trim();
  const patterns: string[] = [normalised];
  if (normalised.includes("health")) {
    patterns.push(normalised.replace("health", "").trim());
  }
  if (normalised === "hormones" || normalised === "hormone tests") {
    patterns.push("hormone", "hormones", "hormonal");
  }
  if (normalised === "women's health" || normalised === "womens health") {
    patterns.push("women", "female", "womens");
  }
  if (normalised === "men's health" || normalised === "mens health") {
    patterns.push("men", "male", "mens");
  }
  if (normalised === "general health" || normalised === "general") {
    patterns.push("general", "wellbeing", "wellness", "comprehensive");
  }
  if (normalised === "cancer screening" || normalised === "cancer") {
    patterns.push("cancer", "screening", "tumour");
  }
  return patterns;
}
