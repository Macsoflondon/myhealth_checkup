/**
 * Canonical label maps + helpers for the standardised comparison rows.
 * Single source of truth — used by tables, filters and admin editors.
 */

export type SampleType =
  | "finger_prick"
  | "venous"
  | "saliva"
  | "urine"
  | "stool"
  | "buccal_swab"
  | "multiple";

export type CollectionMethod =
  | "home_kit"
  | "clinic"
  | "home_visit"
  | "mobile_phleb"
  | "third_party_phleb"
  | "self_arranged"
  | "multiple";

export type CollectionFeeType =
  "none" | "fixed" | "from" | "varies" | "self_arranged";

export type ClinicalReviewType =
  | "included"
  | "optional"
  | "gp_included"
  | "consultant_included"
  | "clinician_included"
  | "not_included"
  | "not_available";

export const COLLECTION_METHOD_LABELS: Record<CollectionMethod, string> = {
  home_kit: "Home kit included",
  clinic: "Clinic appointment included",
  home_visit: "Home visit available",
  mobile_phleb: "Mobile phlebotomy available",
  third_party_phleb: "Third-party phlebotomy accepted",
  self_arranged: "Self-arranged blood draw",
  multiple: "Multiple options available",
};

export const formatPrice = (n: number | null | undefined): string =>
  n == null || Number.isNaN(n) ? "—" : `£${n.toFixed(2)}`;

/** Money for fee labels: whole pounds stay whole (£35), others keep pence (£3.99). */
export const formatFeeAmount = (n: number): string =>
  Number.isInteger(Math.round(n * 100) / 100)
    ? `£${Math.round(n)}`
    : `£${n.toFixed(2)}`;

/**
 * Format the "Additional Collection Fees" cell.
 * Returns "None" when no fee, "+£35" for fixed, "from £50" for from, etc.
 */
export function formatCollectionFee(
  type: CollectionFeeType | null | undefined,
  amount: number | null | undefined,
): { label: string; isFree: boolean } {
  if (!type || type === "none") return { label: "None", isFree: true };
  if (type === "self_arranged") {
    return amount != null && amount > 0
      ? {
          label: `Free if self-arranged, or from ${formatFeeAmount(amount)}`,
          isFree: false,
        }
      : { label: "Patient arranges own phlebotomy", isFree: false };
  }
  if (type === "varies")
    return { label: "Price varies by location", isFree: false };
  if (amount == null) return { label: "—", isFree: true };
  if (type === "from")
    return { label: `from ${formatFeeAmount(amount)}`, isFree: false };
  return { label: `+${formatFeeAmount(amount)}`, isFree: false };
}
