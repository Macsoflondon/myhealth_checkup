import type {
  CategoryChange,
  CategoryReview,
  CategoryReviewTest,
} from "@/api/supabase/categoryRules.api";

/** Shared by every query that reads tests waiting for a page. */
export const CATEGORY_REVIEW_KEY = ["category-review"] as const;

export const testCount = (count: number) =>
  `${count} ${count === 1 ? "test" : "tests"}`;

/** The change a row would make, or null when it is already confirmed there. */
export function changeFor(
  test: CategoryReviewTest,
  chosen: string | undefined,
): CategoryChange | null {
  const to = chosen ?? test.proposed ?? test.current;
  if (!to || (test.decided_by === "confirmed" && to === test.current))
    return null;
  return { id: test.id, from: test.current, to };
}

/** What the check found, in one sentence. */
export function describeReview(review: CategoryReview, search: string): string {
  const { checked, open, matching } = review;
  if (search && matching === 0) return `No listed test matches "${search}".`;
  if (!search && open === 0)
    return `All ${testCount(checked)} are on a confirmed page.`;
  const found = search
    ? `${testCount(matching)} ${matching === 1 ? "matches" : "match"} "${search}".`
    : `${open} of ${testCount(checked)} ${open === 1 ? "needs" : "need"} a look.`;
  return matching > review.tests.length
    ? `${found} The newest ${review.tests.length} are shown.`
    : found;
}

export interface SectionWithoutRule {
  provider_id: string;
  source_section: string;
  tests: number;
  example: string;
}

/** Provider sections that placed no test, because nobody wrote a rule for them. */
export function sectionsWithoutRule(
  tests: readonly CategoryReviewTest[],
): SectionWithoutRule[] {
  const found = new Map<string, SectionWithoutRule>();
  for (const test of tests) {
    if (test.decided_by !== "none" || !test.source_section) continue;
    const key = `${test.provider_id}/${test.source_section}`;
    const entry = found.get(key);
    if (entry) entry.tests += 1;
    else
      found.set(key, {
        provider_id: test.provider_id,
        source_section: test.source_section,
        tests: 1,
        example: test.test_name,
      });
  }
  return [...found.values()].sort((a, b) => b.tests - a.tests);
}
