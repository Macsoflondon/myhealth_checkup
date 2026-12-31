/**
 * Custom hook for Compare tests page data fetching
 * Centralises all test comparison data operations with React Query
 */

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "@/lib/router-compat";
import {
  CompareService,
  type CompareTestData,
} from "@/services/CompareService";
import { isJunkTestName } from "@/utils/is-junk-test-name";
import {
  priceHeadline,
  type CollectionRouteKey,
} from "@/lib/collection-routes";
import { describeSampleType } from "@/lib/sampleType";
import { soldOutLast } from "@/lib/stock";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";

// Query keys
const compareQueryKeys = {
  tests: (category: string, provider: string, search: string) =>
    ["compare", "tests", category, provider, search] as const,
};

export interface CompareFilters {
  searchQuery: string;
  selectedProvider: string;
  priceRange: { min: string; max: string };
  selectedCategory: string;
  sampleMethod: string;
  fastingRequired: string;
  sortBy: string;
}

export const defaultFilters: CompareFilters = {
  searchQuery: "",
  selectedProvider: "all",
  priceRange: { min: "", max: "" },
  selectedCategory: "",
  sampleMethod: "all",
  fastingRequired: "any",
  sortBy: "price-asc",
};

/** The price each card shows, so filters and order agree with what you see. */
const shownPrice = (test: CompareTestData): number =>
  priceHeadline(test).amount ?? Infinity;

const sells = (test: CompareTestData, route: CollectionRouteKey): boolean =>
  test.collection_routes?.some((offer) => offer.route === route) ?? false;

// Filter application logic
function applyLocalFilters(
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
  const { isSoldOut } = useSoldOutTests();

  // Get category from URL on mount
  const urlCategory = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("category") || "";
  }, [location.search]);

  // Use URL category if no filter category is set
  const effectiveCategory = filters.selectedCategory || urlCategory;

  // A failed read stays an error: the page must never call an outage "no
  // tests".
  const testsQuery = useQuery({
    queryKey: compareQueryKeys.tests(
      effectiveCategory,
      filters.selectedProvider,
      filters.searchQuery,
    ),
    queryFn: (): Promise<CompareTestData[]> => {
      const providerFilter =
        filters.selectedProvider === "all"
          ? ["all"]
          : [filters.selectedProvider];
      return filters.searchQuery.trim()
        ? CompareService.searchTests(
            filters.searchQuery,
            providerFilter,
            effectiveCategory || undefined,
          )
        : CompareService.getTestsByCategory(
            effectiveCategory || "all",
            providerFilter,
          );
    },
    staleTime: 2 * 60 * 1000, // 2 minutes
    // Each search text has its own answer of up to 600 rows.
    gcTime: 5 * 60 * 1000,
  });

  // Apply local filters and sorting
  const processedTests = useMemo(() => {
    if (!testsQuery.data) return [];
    const clean = testsQuery.data.filter((test) => !isJunkTestName(test.name));
    const filtered = applyLocalFilters(clean, filters);
    return soldOutLast(sortTests(filtered, filters.sortBy), (test) =>
      isSoldOut(test.id),
    );
  }, [testsQuery.data, filters, isSoldOut]);

  return {
    tests: processedTests,
    urlCategory,
    isLoading: testsQuery.isLoading,
    /** True when the tests could not be read, which is not the same as none. */
    isError: testsQuery.isError,
    error: testsQuery.error,
    isFetching: testsQuery.isFetching,
    refetch: testsQuery.refetch,
  };
}
