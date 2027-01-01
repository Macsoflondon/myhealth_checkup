// The ways a provider sells a test, and the columns a listing stores for
// them. Every price sync writes these columns from here, so one meaning holds
// for every provider. Migration 20261229130000 wrote the same meaning on the
// columns themselves:
//  - a flag is true only when the provider sells that route;
//  - a cost is what the route adds to the listed price: 0 when the price
//    already covers it, null when the route is not sold;
//  - collection_fee_type "self_arranged" says what the flags cannot: the
//    listed price buys the test without a blood draw, and you arrange your own.
//
// Pure TypeScript, so Deno and Vitest both load it.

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

/** The provider_tests columns that say which routes are sold, and their cost. */
export interface CollectionColumns {
  home_kit_available: boolean;
  clinic_visit_available: boolean;
  home_phlebotomy_option: boolean;
  clinic_phlebotomy_cost: number | null;
  home_phlebotomy_cost: number | null;
}

export type CollectionFeeType = "none" | "self_arranged" | "fixed";

export interface FeeColumns {
  collection_fee_type: CollectionFeeType | null;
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
  return {
    home_kit_available: kit !== undefined,
    clinic_visit_available: clinic !== undefined,
    home_phlebotomy_option: nurse !== undefined,
    clinic_phlebotomy_cost: clinic === undefined ? null : round2(clinic),
    home_phlebotomy_cost: nurse === undefined ? null : round2(nurse),
  };
}

/** Cheapest of the routes that cost extra, or null when none does. */
function cheapestExtra(routes: CollectionRoutes): number | null {
  const extras = [routes.kit, routes.clinic, routes.nurse].filter(
    (extra): extra is number => extra !== undefined && extra > 0,
  );
  return extras.length > 0 ? round2(Math.min(...extras)) : null;
}

const isIncluded = (routes: CollectionRoutes): boolean =>
  [routes.kit, routes.clinic, routes.nurse].some((extra) => extra === 0);

/**
 * "self_arranged" with the cheapest blood draw the provider sells, when the
 * listed price leaves the draw to you. Otherwise both are null: the fee rules
 * and the costs beside them say the rest.
 */
export function ownDrawFee(routes: CollectionRoutes): FeeColumns {
  return routes.own !== undefined && !isIncluded(routes)
    ? {
        collection_fee_type: "self_arranged",
        collection_fee_amount: cheapestExtra(routes),
      }
    : { collection_fee_type: null, collection_fee_amount: null };
}

/**
 * The owner's rule of 16/12/2026 for Lola Health, which stores a fee type on
 * every test: "none" when a route costs nothing extra, "self_arranged" when
 * the only free route is your own blood draw, "fixed" when none is free.
 */
export function collectionFee(routes: CollectionRoutes): FeeColumns {
  if (isIncluded(routes))
    return { collection_fee_type: "none", collection_fee_amount: 0 };
  return routes.own === undefined
    ? {
        collection_fee_type: "fixed",
        collection_fee_amount: cheapestExtra(routes),
      }
    : ownDrawFee(routes);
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
  /venous|phlebotomy/i.test(text);
/** "Blood" alone says nothing of how it is taken. */
const saysOnlyBlood = (text: string): boolean =>
  /^\s*(?:whole\s+)?blood(?:\s+sample)?\s*$/i.test(text);

/**
 * The sample type to store, or null to leave the stored one alone. Wording
 * that says the same thing ("Venous blood") or more ("... and cheek swab") is
 * never replaced. A bare "Blood" gives way to anything, and replaces nothing. A swab or
 * urine that the stored wording leaves out is always written.
 */
export function sampleTypeChange(
  stored: string | null | undefined,
  provided: string | null,
): string | null {
  if (!provided) return null;
  if (!stored?.trim()) return provided;
  if (saysOnlyBlood(provided)) return null;
  if (saysOnlyBlood(stored)) return provided;
  const leftOut = [/swab/i, /urine/i].some(
    (second) => second.test(provided) && !second.test(stored),
  );
  return !leftOut &&
    takesFingerPrick(stored) === takesFingerPrick(provided) &&
    takesBloodDraw(stored) === takesBloodDraw(provided)
    ? null
    : provided;
}

/** "Home finger-prick kit, clinic visit or nurse home visit". */
export function collectionMethod(
  routes: CollectionRoutes,
  sample: string | null,
): string | null {
  const names = [
    routes.kit === undefined
      ? null
      : sample === null
        ? "home kit"
        : takesFingerPrick(sample)
          ? "home finger-prick kit"
          : `home ${sample.toLowerCase()} kit`,
    routes.clinic === undefined ? null : "clinic visit",
    routes.nurse === undefined ? null : "nurse home visit",
    routes.own === undefined ? null : "your own blood draw",
  ].filter((name): name is string => name !== null);
  const last = names.pop();
  if (!last) return null;
  const line = names.length > 0 ? `${names.join(", ")} or ${last}` : last;
  return line.charAt(0).toUpperCase() + line.slice(1);
}
