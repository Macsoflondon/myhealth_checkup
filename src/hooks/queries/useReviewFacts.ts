import { useQuery } from "@tanstack/react-query";
import type { ClinicalReviewFacts } from "@/lib/clinical-review";
import { baseTestId } from "@/lib/collectionVariants";
import { fetchReviewFacts, reviewIds } from "@/services/review-facts";

/**
 * One read for a whole table: ask once with every test in it, then look each
 * row up. While it loads, or when it failed, no row says anything about a
 * review.
 */
export function useReviewFacts(ids: readonly string[]): {
  reviewOf: (testId: string) => ClinicalReviewFacts | null;
} {
  const wanted = reviewIds(ids);
  const { data } = useQuery({
    queryKey: ["review-facts", wanted],
    queryFn: () => fetchReviewFacts(wanted),
    enabled: wanted.length > 0,
    staleTime: 5 * 60 * 1000,
  });
  return { reviewOf: (testId) => data?.[baseTestId(testId)] ?? null };
}
