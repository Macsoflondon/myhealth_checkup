import { useQuery } from "@tanstack/react-query";
import type { ClinicalReviewFacts } from "@/lib/clinical-review";
import { baseTestId } from "@/lib/collectionVariants";
import { fetchReviewFacts, reviewIds } from "@/services/review-facts";

/**
 * One read for a whole table: ask once with every test in it, then look each
 * row up. While it loads, or when it failed, no row says anything about a
 * review: a table that words a missing one as "not stated" must look at
 * `unread` first, because then the provider may well have stated it.
 */
export function useReviewFacts(ids: readonly string[]): {
  reviewOf: (testId: string) => ClinicalReviewFacts | null;
  /** Why no row can be looked up, or null once they can. */
  unread: "loading" | "failed" | null;
} {
  const wanted = reviewIds(ids);
  const { data, isError } = useQuery({
    queryKey: ["review-facts", wanted],
    queryFn: () => fetchReviewFacts(wanted),
    enabled: wanted.length > 0,
    staleTime: 5 * 60 * 1000,
  });
  return {
    reviewOf: (testId) => data?.[baseTestId(testId)] ?? null,
    unread: data || wanted.length === 0 ? null : isError ? "failed" : "loading",
  };
}
