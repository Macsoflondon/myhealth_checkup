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

/** Review types that say the test comes with no review. */
const NO_REVIEW = new Set(["not_included", "not_available"]);

const pounds = (value: number): string =>
  `£${Number.isInteger(value) ? value : value.toFixed(2)}`;

export function clinicalReviewNote(
  test: ClinicalReviewFacts,
  providerName: string,
): ClinicalReviewNote | null {
  const type = test.clinical_review_type ?? null;
  const fee =
    typeof test.clinical_review_fee === "number" &&
    Number.isFinite(test.clinical_review_fee)
      ? test.clinical_review_fee
      : null;
  const none = type !== null && NO_REVIEW.has(type);
  const stated = type === "included" || test.gp_review_included === true;
  // The provider's own "no review" wins over an older record that says yes.
  if (stated && !none && test.gp_review_included !== false)
    return {
      label: "Clinical review included",
      description: `${providerName} says a clinician reviews your results.`,
    };
  if (none) return null;
  if (fee !== null && fee > 0)
    return {
      label: "Clinical review available",
      description: `${providerName} offers a clinical review for ${pounds(fee)} more.`,
    };
  if (type !== null && type !== "included")
    return {
      label: "Clinical review available",
      description: `Ask ${providerName} what its clinical review costs.`,
    };
  return null;
}
