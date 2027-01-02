import { formatFeeAmount } from "./comparisonFormat";

/**
 * What a test page may say about a clinician reviewing the results. It says
 * something only when the listed row states it: a review the provider's page
 * states (gp_review_included, read by the price syncs), a recorded review type,
 * or a recorded fee. A row that states nothing shows no section, and so does a
 * row whose page says there is no review.
 */
export interface ClinicalReviewFacts {
  clinical_review_type?: string | null;
  clinical_review_fee?: number | null;
  /** True: the page states a review. False: it states there is none. Null: not stated. */
  gp_review_included?: boolean | null;
}

export interface ClinicalReviewNote {
  label: string;
  description: string;
}

/** Review types that say a review comes with the test. */
const REVIEW_INCLUDED = new Set([
  "included",
  "gp_included",
  "consultant_included",
  "clinician_included",
]);
/** Review types that say the test comes with no review. */
const NO_REVIEW = new Set(["not_included", "not_available"]);

/**
 * What the row states: a review that is included, or one that is offered and
 * its fee when the fee is stated and above 0. Null: nothing is stated, or the
 * provider says there is none. A fee of 0 on its own states nothing.
 */
export function clinicalReviewFact(
  test: ClinicalReviewFacts,
): { included: true } | { included: false; fee: number | null } | null {
  const type = test.clinical_review_type ?? null;
  const stored = test.clinical_review_fee;
  const fee =
    typeof stored === "number" && Number.isFinite(stored) && stored > 0
      ? stored
      : null;
  const none = type !== null && NO_REVIEW.has(type);
  const typed = type !== null && REVIEW_INCLUDED.has(type);
  const stated = typed || test.gp_review_included === true;
  // The provider's own "no review" wins over an older record that says yes.
  if (stated && !none && test.gp_review_included !== false)
    return { included: true };
  if (none) return null;
  return fee !== null || (type !== null && !typed)
    ? { included: false, fee }
    : null;
}

/**
 * A table's cell: "Included", "Not included" when the provider says so, or
 * the review on offer with its fee. Null when the page states neither.
 */
export function clinicalReviewCell(
  test: ClinicalReviewFacts | null,
): { label: string; included: boolean } | null {
  if (!test) return null;
  const fact = clinicalReviewFact(test);
  if (fact?.included) return { label: "Included", included: true };
  if (fact)
    return {
      label:
        fact.fee === null
          ? "Optional"
          : `Optional (+${formatFeeAmount(fact.fee)})`,
      included: false,
    };
  const refused =
    test.gp_review_included === false ||
    NO_REVIEW.has(test.clinical_review_type ?? "");
  return refused ? { label: "Not included", included: false } : null;
}

export function clinicalReviewNote(
  test: ClinicalReviewFacts,
  providerName: string,
): ClinicalReviewNote | null {
  const fact = clinicalReviewFact(test);
  if (!fact) return null;
  if (fact.included)
    return {
      label: "Clinical review included",
      description: `${providerName} says a clinician reviews your results.`,
    };
  return {
    label: "Clinical review available",
    description:
      fact.fee === null
        ? `Ask ${providerName} what its clinical review costs.`
        : `${providerName} offers a clinical review for ${formatFeeAmount(fact.fee)} more.`,
  };
}
