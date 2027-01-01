import { useState, useCallback, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import type {
  EnhancedTestData,
  ComparisonResult,
  SavedComparison,
} from "@/types/comparison";
import { PROVIDER_NAMES, PROVIDER_LOGOS } from "@/constants/providers";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import {
  priceHeadline,
  wholePrice,
  type RouteOffer,
} from "@/lib/collection-routes";
import {
  sanitiseTurnaroundText,
  turnaroundInDays,
} from "@/lib/resolve-test-fields";

export interface RawTestRow {
  id?: string;
  test_name?: string;
  category?: string | null;
  description?: string | null;
  price?: number | null;
  /** Every route with its own whole price, cheapest first. */
  collection_routes: readonly RouteOffer[] | null;
  is_addon?: boolean | null;
  provider_id?: string;
  sample_type?: string | null;
  biomarker_count?: number | null;
  count_label?: string | null;
  biomarkers_list?: unknown;
  turnaround_days_text?: string | null;
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  gp_consultation_included?: boolean | null;
  gp_consultation_cost?: number | null;
  phlebotomy_included?: boolean | null;
  phlebotomy_cost?: number | null;
  url?: string | null;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  image_url?: string | null;
  collection_method?: string | null;
  clinical_review_type?: string | null;
  clinical_review_fee?: number | null;
  updated_at?: string | null;
}

/**
 * Transform a raw `provider_tests` row into the comparison system's display
 * shape. Exported standalone (not just as a `useCallback` inside the hook)
 * so the honesty of each field can be tested directly — see
 * `useEnhancedComparison.honesty.test.ts`. Missing real data must come
 * through as `null`/`[]`, never a plausible-looking invented value: this
 * function used to default a missing biomarker count/list by keyword-
 * matching the test's free-text description, default turnaround to a flat
 * 3 days, and hardcode `["UKAS", "CQC"]` as every test's accreditations
 * (2026-10-23 test-card audit, pass 4). It carries no accreditation at all
 * since 31/12/2026: the comparison table reads the accreditation record by
 * provider (useProviderAccreditations).
 */
export function transformRawTestToEnhanced(
  rawTest: RawTestRow,
): EnhancedTestData {
  const test = rawTest;
  const basePrice = test.price ?? null;
  const gpCost = test.gp_consultation_included
    ? 0
    : test.gp_consultation_cost || 0;
  const phlebCost = test.phlebotomy_included ? 0 : test.phlebotomy_cost || 0;

  const providerId = test.provider_id ?? "";
  const providerName = PROVIDER_NAMES[providerId] || providerId;
  const providerLogo = PROVIDER_LOGOS[providerId] || "";

  const sampleTypeCode = test.sample_type ?? null;
  const collectionMethod = (test.collection_method ??
    null) as EnhancedTestData["collectionMethod"];
  const clinicalReviewType = (test.clinical_review_type ??
    null) as EnhancedTestData["clinicalReviewType"];
  const clinicalReviewFee =
    test.clinical_review_fee != null ? Number(test.clinical_review_fee) : null;

  const priced = {
    price: basePrice,
    is_addon: test.is_addon,
    collection_routes: test.collection_routes,
  };

  return {
    id: test.id ?? "",
    testName: test.test_name ?? "",
    provider: providerName,
    providerId: providerId,
    providerLogo: providerLogo,
    image_url: rawTest.image_url ?? null,
    category: test.category || "General Health",
    basePrice,
    gpConsultationIncluded: test.gp_consultation_included || false,
    gpConsultationCost: test.gp_consultation_cost ?? null,
    phlebotomyIncluded: test.phlebotomy_included || false,
    phlebotomyCost: test.phlebotomy_cost ?? null,
    // Dead/unrendered legacy field — kept null-safe, never shown to users
    totalEstimatedCost: (basePrice ?? 0) + gpCost + phlebCost,
    turnaround: sanitiseTurnaroundText(test.turnaround_days_text),
    turnaroundDays: turnaroundInDays(test.turnaround_days_text),
    sampleType: (test.sample_type ||
      "finger-prick") as EnhancedTestData["sampleType"],
    homeKitAvailable: test.home_kit_available ?? null,
    clinicVisitAvailable: test.clinic_visit_available ?? null,
    sampleTypeCode: sampleTypeCode as EnhancedTestData["sampleTypeCode"],
    collectionMethod,
    clinicalReviewType,
    clinicalReviewFee,
    totalExpectedCost: priceHeadline(priced).amount,
    wholePrice: wholePrice(priced),
    is_addon: test.is_addon ?? null,
    collection_routes: test.collection_routes,
    biomarkerCount: test.biomarker_count ?? null,
    countLabel: test.count_label ?? null,
    biomarkersList: (test.biomarkers_list as string[] | null) ?? null,
    description: test.description || "",
    url: test.url ?? null,
    urlVerified: test.url_verified ?? null,
    dataSource: "database",
    lastUpdated: test.updated_at ?? undefined,
  };
}

/**
 * Which of the tests compared is cheapest, fastest and widest. A test wins
 * only on a figure it states: the lowest price that covers taking the sample,
 * a stated result time, a stated count. Nothing wins when two tests share the
 * best figure, or when only one of the tests states it: there is no other to
 * be faster than. A sold-out test wins nothing, because nobody can buy it.
 */
export function comparisonAwards(
  tests: readonly EnhancedTestData[],
  isSoldOut: (testId: string) => boolean = () => false,
): Pick<
  ComparisonResult,
  "bestValue" | "fastestResults" | "mostComprehensive"
> {
  const onSale = tests.filter((test) => !isSoldOut(test.id));
  const winner = (
    figure: (test: EnhancedTestData) => number | null | undefined,
    beats: (a: number, b: number) => boolean,
  ): string | null => {
    const stated = (list: readonly EnhancedTestData[]) =>
      list.flatMap((test) => {
        const value = figure(test);
        return value != null && Number.isFinite(value)
          ? [{ id: test.id, value }]
          : [];
      });
    if (stated(tests).length < 2) return null;
    const [best, next] = stated(onSale).sort((a, b) =>
      beats(a.value, b.value) ? -1 : beats(b.value, a.value) ? 1 : 0,
    );
    return best && best.value !== next?.value ? best.id : null;
  };
  return {
    bestValue: winner(
      (test) => test.wholePrice,
      (a, b) => a < b,
    ),
    fastestResults: winner(
      (test) => test.turnaroundDays,
      (a, b) => a < b,
    ),
    // A test whose count needs words of its own ("Up to 150 biomarkers", "18
    // cancer types", a list that names a panel) cannot be ranked by its bare
    // number, and no other test can be called wider than it.
    mostComprehensive: tests.some((test) => test.countLabel)
      ? null
      : winner(
          (test) =>
            test.biomarkerCount != null && test.biomarkerCount > 0
              ? test.biomarkerCount
              : null,
          (a, b) => a > b,
        ),
  };
}

export function useEnhancedComparison() {
  const { user } = useAuth();
  const { isSoldOut } = useSoldOutTests();
  const [selectedTests, setSelectedTests] = useState<EnhancedTestData[]>([]);
  const [savedComparisons, setSavedComparisons] = useState<SavedComparison[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(false);

  // Transform raw test data to enhanced format
  const transformToEnhanced = useCallback(transformRawTestToEnhanced, []);

  // Add test to comparison
  const addToComparison = useCallback((test: EnhancedTestData) => {
    setSelectedTests((prev) => {
      if (prev.find((t) => t.id === test.id)) {
        return prev;
      }
      if (prev.length >= 4) {
        toast.error("Maximum 4 tests can be compared at once");
        return prev;
      }
      return [...prev, test];
    });
  }, []);

  // Remove test from comparison
  const removeFromComparison = useCallback((testId: string) => {
    setSelectedTests((prev) => prev.filter((t) => t.id !== testId));
  }, []);

  // Clear all selected tests
  const clearComparison = useCallback(() => {
    setSelectedTests([]);
  }, []);

  // Calculate comparison results
  const comparisonResult = useMemo((): ComparisonResult | null => {
    if (selectedTests.length < 2) return null;

    const { bestValue, fastestResults, mostComprehensive } = comparisonAwards(
      selectedTests,
      isSoldOut,
    );

    // Calculate biomarker overlap — a null biomarkersList means no real list
    // is known, treated as an empty set rather than crashing on `.map`.
    const allBiomarkers = selectedTests.map(
      (t) => new Set((t.biomarkersList ?? []).map((b) => b.toLowerCase())),
    );
    const overlap = allBiomarkers.reduce(
      (acc, set) => new Set([...acc].filter((x) => set.has(x))),
    );

    // Calculate unique biomarkers per test
    const uniqueBiomarkers: Record<string, string[]> = {};
    selectedTests.forEach((test) => {
      const testBiomarkers = new Set(
        (test.biomarkersList ?? []).map((b) => b.toLowerCase()),
      );
      const unique = [...testBiomarkers].filter((b) => {
        const inOthers = selectedTests
          .filter((t) => t.id !== test.id)
          .some((t) =>
            (t.biomarkersList ?? []).map((x) => x.toLowerCase()).includes(b),
          );
        return !inOthers;
      });
      uniqueBiomarkers[test.id] = unique;
    });

    return {
      tests: selectedTests,
      bestValue,
      fastestResults,
      mostComprehensive,
      biomarkerOverlap: [...overlap],
      uniqueBiomarkers,
    };
  }, [selectedTests, isSoldOut]);

  // Save comparison
  const saveComparison = useCallback(
    async (name: string, notes?: string) => {
      // The page offers saving to a signed-in member only.
      if (!user) return null;

      if (selectedTests.length < 2) {
        toast.error("Select at least 2 tests to save a comparison");
        return null;
      }

      setIsLoading(true);
      try {
        const { data, error } = await supabase
          .from("saved_comparisons")
          .insert({
            user_id: user.id,
            comparison_name: name,
            test_ids: selectedTests.map((t) => t.id),
            category: selectedTests[0]?.category || null,
            notes: notes || null,
          })
          .select()
          .single();

        if (error) throw error;

        toast.success("Comparison saved");
        return data;
      } catch (error) {
        console.error("Error saving comparison:", error);
        toast.error("Failed to save comparison");
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [user, selectedTests],
  );

  // Load saved comparisons
  const loadSavedComparisons = useCallback(async () => {
    if (!user) return;

    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("saved_comparisons")
        .select(
          "id, user_id, comparison_name, test_ids, category, notes, created_at, updated_at",
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setSavedComparisons(
        data?.map((item) => ({
          id: item.id,
          userId: item.user_id,
          comparisonName: item.comparison_name,
          testIds: item.test_ids,
          category: item.category,
          notes: item.notes,
          createdAt: item.created_at ?? "",
          updatedAt: item.updated_at ?? "",
        })) || [],
      );
    } catch (error) {
      console.error("Error loading saved comparisons:", error);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  // Delete saved comparison
  const deleteSavedComparison = useCallback(
    async (id: string) => {
      if (!user) return;

      try {
        const { error } = await supabase
          .from("saved_comparisons")
          .delete()
          .eq("id", id)
          .eq("user_id", user.id);

        if (error) throw error;

        setSavedComparisons((prev) => prev.filter((c) => c.id !== id));
        toast.success("Comparison deleted");
      } catch (error) {
        console.error("Error deleting comparison:", error);
        toast.error("Failed to delete comparison");
      }
    },
    [user],
  );

  return {
    selectedTests,
    comparisonResult,
    savedComparisons,
    isLoading,
    addToComparison,
    removeFromComparison,
    clearComparison,
    saveComparison,
    loadSavedComparisons,
    deleteSavedComparison,
    transformToEnhanced,
  };
}
