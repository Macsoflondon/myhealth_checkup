// The one rule for a listing's total expected cost. It mirrors
// computeTotalExpectedCost in src/lib/comparisonFormat.ts line for line;
// src/lib/__tests__/expected-total-parity.test.ts fails when the two differ.
//
// Total = price, plus a "fixed" or "from" collection fee, plus a clinical
// review fee only when the review is mandatory. A "self_arranged", "varies"
// or "none" collection fee adds nothing: the cheapest route costs no more
// than the listed price.
//
// Imports nothing, so Deno and Vitest both load it.
export function expectedTotal(
  basePrice: number | null,
  collectionFeeType: string | null | undefined,
  collectionFeeAmount: number | null | undefined,
  clinicalReviewType?: string | null,
  clinicalReviewFee?: number | null,
): number | null {
  if (basePrice == null) return null;
  let total = basePrice;
  if (
    (collectionFeeType === "fixed" || collectionFeeType === "from") &&
    collectionFeeAmount
  )
    total += collectionFeeAmount;
  if (
    clinicalReviewType &&
    clinicalReviewType !== "optional" &&
    clinicalReviewType !== "not_included" &&
    clinicalReviewType !== "not_available" &&
    clinicalReviewFee
  )
    total += clinicalReviewFee;
  return total;
}
