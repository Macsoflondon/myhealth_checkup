/**
 * Custom hook for Compare tests page data fetching
 * Centralises all test comparison data operations with React Query
 */

import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "@/lib/router-compat";
import {
  CompareService,
  type CompareTestData,
} from "@/services/CompareService";
import { logger } from "@/lib/logger";
import { isJunkTestName } from "@/utils/is-junk-test-name";
import {
  priceHeadline,
  type CollectionRouteKey,
} from "@/lib/collection-routes";
import { formatClinicalReview } from "@/lib/comparisonFormat";
import { COMPARE_SORT } from "@/lib/listing-order";
import { describeSampleType } from "@/lib/sampleType";

// Query keys
const compareQueryKeys = {
  tests: (category: string, provider: string, search: string) =>
    ["compare", "tests", category, provider, search] as const,
  categories: () => ["compare", "categories"] as const,
};

export interface CompareFilters {
  searchQuery: string;
  selectedProvider: string;
  priceRange: { min: string; max: string };
  selectedCategory: string;
  sampleMethod: string;
  fastingRequired: string;
  gpReview: boolean;
  sortBy: string;
}

export const defaultFilters: CompareFilters = {
  searchQuery: "",
  selectedProvider: "all",
  priceRange: { min: "", max: "" },
  selectedCategory: "",
  sampleMethod: "all",
  fastingRequired: "any",
  gpReview: false,
  sortBy: COMPARE_SORT,
};

/** The price each card shows, so filters and order agree with what you see. */
const shownPrice = (test: CompareTestData): number =>
  priceHeadline(test).amount ?? Infinity;

const sells = (test: CompareTestData, route: CollectionRouteKey): boolean =>
  test.collection_routes?.some((offer) => offer.route === route) ?? false;

// Filter application logic
export function applyLocalFilters(
  tests: CompareTestData[],
  filters: CompareFilters,
): CompareTestData[] {
  let filtered = [...tests];

  // Price range filter
  if (filters.priceRange.min) {
    filtered = filtered.filter(
      (test) => shownPrice(test) >= parseFloat(filters.priceRange.min),
    );
  }
  if (filters.priceRange.max) {
    filtered = filtered.filter(
      (test) => shownPrice(test) <= parseFloat(filters.priceRange.max),
    );
  }

  // Sample method filter. "finger-prick" covers home blood samples, including
  // capillary blood from the QuickDraw upper-arm device (never venous).
  if (filters.sampleMethod && filters.sampleMethod !== "all") {
    filtered = filtered.filter((test) => {
      switch (filters.sampleMethod) {
        case "finger-prick": {
          const kit = test.collection_routes?.find(
            (offer) => offer.route === "home_kit",
          );
          if (!kit) return false;
          const { token } = describeSampleType(kit.label);
          return (
            token == null || token === "finger_prick" || token === "capillary"
          );
        }
        case "venous":
          return sells(test, "clinic") || sells(test, "self_arranged");
        case "home-phlebotomy":
          return sells(test, "home_visit");
        default:
          return true;
      }
    });
  }

  // A review comes with a test when that test's own listing says so. It is
  // not a property of the provider: most of a provider's tests have none.
  if (filters.gpReview) {
    filtered = filtered.filter(
      (test) =>
        formatClinicalReview(test.clinicalReviewType, test.clinicalReviewFee)
          .isIncluded,
    );
  }

  return filtered;
}

// Sort logic
function sortTests(
  tests: CompareTestData[],
  sortBy: string,
): CompareTestData[] {
  const sorted = [...tests];

  switch (sortBy) {
    case "price-asc":
      return sorted.sort((a, b) => shownPrice(a) - shownPrice(b));
    case "price-desc":
      return sorted.sort((a, b) => shownPrice(b) - shownPrice(a));
    case "turnaround":
      return sorted.sort(
        (a, b) => (a.turnaroundDays ?? 999) - (b.turnaroundDays ?? 999),
      );
    default:
      return sorted.sort((a, b) => shownPrice(a) - shownPrice(b));
  }
}

export function useCompareTestsData(filters: CompareFilters) {
  const location = useLocation();

  // Get category from URL on mount
  const urlCategory = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("category") || "";
  }, [location.search]);

  // Use URL category if no filter category is set
  const effectiveCategory = filters.selectedCategory || urlCategory;

  // Categories query
  const categoriesQuery = useQuery({
    queryKey: compareQueryKeys.categories(),
    queryFn: async () => {
      try {
        return await CompareService.getCategories();
      } catch (error) {
        logger.error("Error fetching categories:", error);
        return [];
      }
    },
    staleTime: 10 * 60 * 1000, // 10 minutes
  });

  // Tests query
  const testsQuery = useQuery({
    queryKey: compareQueryKeys.tests(
      effectiveCategory,
      filters.selectedProvider,
      filters.searchQuery,
    ),
    queryFn: async () => {
      try {
        const providerFilter =
          filters.selectedProvider === "all"
            ? ["all"]
            : [filters.selectedProvider];

        let results: CompareTestData[] = [];

        if (filters.searchQuery.trim()) {
          results = await CompareService.searchTests(
            filters.searchQuery,
            providerFilter,
            effectiveCategory || undefined,
          );
        } else {
          const categoryName = effectiveCategory || "all";
          results = await CompareService.getTestsByCategory(
            categoryName,
            providerFilter,
          );
        }

        return results;
      } catch (error) {
        logger.error("Error fetching tests:", error);
        return [];
      }
    },
    staleTime: 2 * 60 * 1000, // 2 minutes
  });

  // Apply local filters and sorting
  const processedTests = useMemo(() => {
    if (!testsQuery.data) return [];
    const clean = testsQuery.data.filter((test) => !isJunkTestName(test.name));
    const filtered = applyLocalFilters(clean, filters);
    return sortTests(filtered, filters.sortBy);
  }, [testsQuery.data, filters]);

  // Clear cache
  const clearCache = useCallback(() => {
    CompareService.clearCache();
  }, []);

  return {
    // Data
    tests: processedTests,
    categories: categoriesQuery.data || [],
    urlCategory,

    // Loading states
    isLoading: testsQuery.isLoading,
    isCategoriesLoading: categoriesQuery.isLoading,

    // Error states
    error: testsQuery.error,
    categoriesError: categoriesQuery.error,

    // Refetch
    refetch: testsQuery.refetch,
    refetchCategories: categoriesQuery.refetch,

    // Utilities
    clearCache,
  };
}
