import { supabase } from "@/integrations/supabase/client";
import type { ClinicalReviewFacts } from "@/lib/clinical-review";
import { baseTestId } from "@/lib/collectionVariants";
import { isUuid } from "@/lib/is-uuid";

const IDS_PER_READ = 200;

/** The ids to ask for: each test once, whatever collection route it names. */
export const reviewIds = (
  ids: readonly (string | null | undefined)[],
): string[] =>
  [...new Set(ids.flatMap((id) => (id ? [baseTestId(id)] : [])))]
    .filter(isUuid)
    .sort();

/**
 * What each provider's page states about a clinician's review, by test. The
 * one read behind the guides and the comparison tables: the listing view does
 * not carry the fact, and the test page reads the same columns of the same
 * row. It throws when any part fails, because a stored type without the
 * provider's own "no review" could state the opposite.
 */
export async function fetchReviewFacts(
  ids: readonly (string | null | undefined)[],
): Promise<Record<string, ClinicalReviewFacts>> {
  const wanted = reviewIds(ids);
  const batches: string[][] = [];
  for (let i = 0; i < wanted.length; i += IDS_PER_READ)
    batches.push(wanted.slice(i, i + IDS_PER_READ));
  const rows = await Promise.all(
    batches.map(async (batch) => {
      const { data, error } = await supabase
        .from("provider_tests")
        .select(
          "id, gp_review_included, clinical_review_type, clinical_review_fee",
        )
        .in("id", batch);
      if (error) throw error;
      return data ?? [];
    }),
  );
  return Object.fromEntries(rows.flat().map(({ id, ...facts }) => [id, facts]));
}
