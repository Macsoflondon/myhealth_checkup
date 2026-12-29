// The ways a provider sells a test, and the columns a listing stores for
// them. Every price sync writes these columns through collectionColumns(), so
// one meaning holds for every provider:
//  - a flag is true only when the provider sells that route;
//  - a cost is what the route adds to the listed price: 0 when the price
//    already covers it, null when the route is not sold;
//  - the fee type follows the owner's rule of 16/12/2026: "none" when a route
//    costs nothing extra, "self_arranged" when the only free route is a blood
//    draw you arrange yourself, "fixed" when every route costs extra.
//
// Pure TypeScript, so Deno and Vitest both load it.
import { expectedTotal } from "./expected-total.ts";

/** What each route adds to the listed price, in pounds. Absent = not sold. */
export interface CollectionRoutes {
  /** A kit you use yourself at home. */
  kit?: number;
  /** A blood draw you arrange yourself. */
  own?: number;
  /** A blood draw at a clinic. */
  clinic?: number;
  /** A nurse visit to your home. */
  nurse?: number;
}

export type CollectionFeeType = "none" | "self_arranged" | "fixed";

/** The provider_tests columns that say how a sample is taken. */
export interface CollectionColumns {
  home_kit_available: boolean;
  clinic_visit_available: boolean;
  home_phlebotomy_option: boolean;
  clinic_phlebotomy_cost: number | null;
  home_phlebotomy_cost: number | null;
  collection_fee_type: CollectionFeeType;
  /** Cheapest paid route, 0 when one is free, null when no price is stated. */
  collection_fee_amount: number | null;
}

export const round2 = (amount: number): number =>
  Math.round(amount * 100) / 100;

/** The columns for a set of routes, or null when the provider states none. */
export function collectionColumns(
  routes: CollectionRoutes,
): CollectionColumns | null {
  const { kit, own, clinic, nurse } = routes;
  if ([kit, own, clinic, nurse].every((extra) => extra === undefined))
    return null;
  const included = [kit, clinic, nurse].some((extra) => extra === 0);
  const paid = [kit, clinic, nurse].filter(
    (extra): extra is number => extra !== undefined && extra > 0,
  );
  const cheapest = paid.length > 0 ? round2(Math.min(...paid)) : null;
  return {
    home_kit_available: kit !== undefined,
    clinic_visit_available: clinic !== undefined,
    home_phlebotomy_option: nurse !== undefined,
    clinic_phlebotomy_cost: clinic === undefined ? null : round2(clinic),
    home_phlebotomy_cost: nurse === undefined ? null : round2(nurse),
    collection_fee_type: included
      ? "none"
      : own !== undefined
        ? "self_arranged"
        : "fixed",
    collection_fee_amount: included ? 0 : cheapest,
  };
}

/** The stored total: the price plus only a fee nobody can avoid. */
export function listingTotal(
  price: number,
  fee: Pick<
    CollectionColumns,
    "collection_fee_type" | "collection_fee_amount"
  > | null,
  review: { type?: string | null; fee?: number | null } = {},
): number {
  return round2(
    expectedTotal(
      price,
      fee?.collection_fee_type,
      fee?.collection_fee_amount,
      review.type,
      review.fee,
    ) ?? price,
  );
}

/** The blood sample a set of routes takes, in the catalogue's wording. */
export function bloodSampleType(routes: CollectionRoutes): string | null {
  const drawn = [routes.own, routes.clinic, routes.nurse].some(
    (extra) => extra !== undefined,
  );
  if (routes.kit !== undefined)
    return drawn ? "Finger-prick or venous" : "Finger-prick";
  return drawn ? "Venous" : null;
}

const takesFingerPrick = (text: string): boolean =>
  /finger|capillary|quickdraw/i.test(text);
const takesBloodDraw = (text: string): boolean =>
  /venous|phlebotomy|^\s*blood\s*$/i.test(text);

/**
 * The sample type to store, or null to leave the stored one alone. Wording
 * that says the same thing ("Venous blood") or more ("... and cheek swab") is
 * never replaced.
 */
export function sampleTypeChange(
  stored: string | null | undefined,
  provided: string | null,
): string | null {
  if (!provided) return null;
  if (!stored?.trim()) return provided;
  return takesFingerPrick(stored) === takesFingerPrick(provided) &&
    takesBloodDraw(stored) === takesBloodDraw(provided)
    ? null
    : provided;
}

/** One line that names the routes, in the words the catalogue already uses. */
export function collectionMethod(
  routes: CollectionRoutes,
  sample: string | null,
): string | null {
  const fingerPrick = sample !== null && takesFingerPrick(sample);
  const kit =
    routes.kit === undefined
      ? null
      : fingerPrick
        ? "Home finger-prick kit"
        : sample
          ? `Self-collected home ${sample.toLowerCase()} kit`
          : "Home kit";
  const parts = [
    kit,
    routes.own === undefined ? null : "Your own blood draw",
    routes.clinic === undefined ? null : "clinic phlebotomy",
    routes.nurse === undefined ? null : "nurse home visit",
  ].filter((part): part is string => part !== null);
  const line = parts.join("; ");
  return line ? line.charAt(0).toUpperCase() + line.slice(1) : null;
}
