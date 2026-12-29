/**
 * The ways a provider lets you give a sample for one test, and what the whole
 * test costs with each one.
 *
 * unified_provider_tests holds the cheapest way only. The other ways come from
 * the provider's fee rules and the test's own row. The view takes the same
 * steps in SQL (migration 20261229130000), and
 * __tests__/fixtures/collection-routes.json holds real rows both must agree on.
 *
 * Every price on the site goes through priceHeadline(), so a price is always
 * shown with the collection route it buys.
 */
import {
  formatFeeAmount,
  type CollectionFeeType,
} from "@/lib/comparisonFormat";
import { homeKitSampleLabel } from "@/lib/sampleType";

export type CollectionRouteKey =
  "home_kit" | "clinic" | "home_visit" | "self_arranged";

export type RouteCost =
  /** The test price covers it. */
  | "included"
  /** A stated fee on top of the test price. */
  | "added"
  /** A stated lowest fee on top of the test price. */
  | "from"
  /** You arrange the blood draw yourself, so the price leaves it out. */
  | "not_included"
  /** The provider sells this route but we hold no fee for it. */
  | "not_stated";

export interface RouteOffer {
  route: CollectionRouteKey;
  label: string;
  cost: RouteCost;
  /** Added to the test price. Null when nothing is stated or included. */
  fee: number | null;
  /** The whole test with this route. Null when the fee is not stated. */
  total: number | null;
}

export type FeeRuleRoute =
  "any" | "home_kit" | "clinic_only" | "home_visit" | "own_draw";

export interface CollectionFeeRule {
  provider_id: string;
  route: FeeRuleRoute;
  fee_type: CollectionFeeType;
  fee_amount: number | null;
}

/** What a row has to say for its routes to be worked out. */
export interface RouteSource {
  provider_id?: string | null;
  is_addon?: boolean | null;
  price: number | null;
  /** Sample token from the view, e.g. "venous". Null counts as blood. */
  sample_type?: string | null;
  /** The provider's own wording, used for the kit label only. */
  sample_type_raw?: string | null;
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  home_phlebotomy_option?: boolean | null;
  /** What a route adds to the price of this test. 0 means included. */
  clinic_phlebotomy_cost?: number | null;
  home_phlebotomy_cost?: number | null;
  /** A charge every buyer of this test pays (Medichecks partner clinic only). */
  collection_fee?: number | null;
  /** The test's own fee type. "self_arranged" means it is sold without a draw. */
  own_fee_type?: CollectionFeeType | null;
  clinical_review_type?: string | null;
  clinical_review_fee?: number | null;
}

const ROUTE_ORDER: readonly CollectionRouteKey[] = [
  "home_kit",
  "clinic",
  "home_visit",
  "self_arranged",
];

const BLOOD_SAMPLES: ReadonlySet<string> = new Set([
  "venous",
  "finger_prick",
  "capillary",
  "multiple",
]);

/** Review types that cost nothing unless you choose them. */
const OPTIONAL_REVIEWS: ReadonlySet<string> = new Set([
  "optional",
  "not_included",
  "not_available",
]);

const pence = (n: number): number => Math.round(n * 100) / 100;

const positive = (n: number | null | undefined): number | null =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;

/** A clinician review every buyer pays for. */
export function mandatoryReviewFee(
  type: string | null | undefined,
  fee: number | null | undefined,
): number {
  return type && !OPTIONAL_REVIEWS.has(type) ? (positive(fee) ?? 0) : 0;
}

type Fee = Pick<RouteOffer, "cost" | "fee">;
const INCLUDED: Fee = { cost: "included", fee: 0 };
const NOT_STATED: Fee = { cost: "not_stated", fee: null };
const NOT_INCLUDED: Fee = { cost: "not_included", fee: null };
const added = (fee: number): Fee => ({ cost: "added", fee });

/** A rule that names an amount. Null when the test's own row has to say. */
function ruleFee(rule: CollectionFeeRule | undefined): Fee | null {
  const amount = positive(rule?.fee_amount);
  if (!rule || amount == null) return null;
  if (rule.fee_type === "from") return { cost: "from", fee: amount };
  // A "self_arranged" rule carries the provider's own draw fee as its amount.
  return rule.fee_type === "fixed" || rule.fee_type === "self_arranged"
    ? added(amount)
    : null;
}

function kitFee(rule: CollectionFeeRule | undefined): Fee {
  if (rule?.fee_type === "none") return INCLUDED;
  return ruleFee(rule) ?? NOT_STATED;
}

function clinicFee(
  row: RouteSource,
  rule: CollectionFeeRule | undefined,
  isBlood: boolean,
): Fee {
  if (!isBlood) {
    // Fee rules describe a blood draw, so they say nothing about a urine or
    // stool sample unless the provider includes the appointment.
    if (rule?.fee_type === "none") return INCLUDED;
    const charge = positive(row.collection_fee);
    return charge == null ? NOT_STATED : added(charge);
  }
  const stated = ruleFee(rule);
  if (stated) return stated;
  const own = positive(row.clinic_phlebotomy_cost);
  if (own != null) return added(own);
  if (rule?.fee_type === "none") return INCLUDED;
  return rule?.fee_type === "varies" && row.clinic_phlebotomy_cost === 0
    ? INCLUDED
    : NOT_STATED;
}

function homeVisitFee(
  row: RouteSource,
  rule: CollectionFeeRule | undefined,
): Fee {
  const own = positive(row.home_phlebotomy_cost);
  return ruleFee(rule) ?? (own == null ? NOT_STATED : added(own));
}

function kitLabel(rawSample: string | null | undefined): string {
  if (/finger/i.test(rawSample ?? "")) return "At-home finger-prick kit";
  const kit = homeKitSampleLabel(rawSample);
  return kit ? `At-home kit (${kit})` : "At-home kit";
}

/**
 * Every route the provider sells with this test, cheapest first. Equal prices
 * put the route that includes more first. An add-on uses the sample of the
 * main test, so it has no route of its own.
 */
export function collectionRoutes(
  row: RouteSource,
  rules: readonly CollectionFeeRule[],
): RouteOffer[] {
  const price = positive(row.price);
  if (price == null || row.is_addon) return [];

  const ruleFor = (...routes: FeeRuleRoute[]) => {
    for (const route of routes) {
      const hit = rules.find(
        (rule) => rule.provider_id === row.provider_id && rule.route === route,
      );
      if (hit) return hit;
    }
    return undefined;
  };
  const isBlood = row.sample_type == null || BLOOD_SAMPLES.has(row.sample_type);
  const review = mandatoryReviewFee(
    row.clinical_review_type,
    row.clinical_review_fee,
  );
  const clinicRule = ruleFor("clinic_only", "any");
  const ownDrawRule = ruleFor("own_draw");
  const hasHomeVisit =
    isBlood &&
    (positive(row.home_phlebotomy_cost) != null ||
      row.home_phlebotomy_option === true);
  // The test's own row decides when it states a fee type. Otherwise a provider
  // that accepts your own draw does so wherever it also sends a nurse.
  const hasOwnDraw =
    isBlood &&
    (row.own_fee_type === "self_arranged" ||
      (row.own_fee_type == null &&
        hasHomeVisit &&
        (ownDrawRule?.fee_type === "none" ||
          clinicRule?.fee_type === "self_arranged")));

  const offers: RouteOffer[] = [];
  const offer = (route: CollectionRouteKey, label: string, fee: Fee) =>
    offers.push({
      route,
      label,
      ...fee,
      total:
        fee.cost === "not_stated"
          ? null
          : pence(price + (fee.fee ?? 0) + review),
    });

  if (row.home_kit_available)
    offer(
      "home_kit",
      kitLabel(row.sample_type_raw ?? row.sample_type),
      kitFee(ruleFor("home_kit", "any")),
    );
  if (row.clinic_visit_available)
    offer(
      "clinic",
      isBlood ? "Clinic blood draw" : "Clinic visit",
      clinicFee(row, clinicRule, isBlood),
    );
  if (hasHomeVisit)
    offer(
      "home_visit",
      "Nurse home visit",
      homeVisitFee(row, ruleFor("home_visit")),
    );
  if (hasOwnDraw)
    offer("self_arranged", "Arrange your own blood draw", NOT_INCLUDED);

  return offers.sort(
    (a, b) =>
      (a.total ?? Infinity) - (b.total ?? Infinity) ||
      ROUTE_ORDER.indexOf(a.route) - ROUTE_ORDER.indexOf(b.route),
  );
}

// ─── What a price says ───────────────────────────────────────────────────────

const SHORT_LABELS: Record<CollectionRouteKey, string> = {
  home_kit: "At-home kit",
  clinic: "Clinic visit",
  home_visit: "Nurse home visit",
  self_arranged: "Self-arranged blood draw",
};

const FEE_NAMES: Record<CollectionRouteKey, string> = {
  home_kit: "home kit",
  clinic: "clinic visit",
  home_visit: "nurse visit",
  self_arranged: "blood draw",
};

const ROUTE_DETAILS: Record<CollectionRouteKey, string> = {
  home_kit: "You collect the sample at home and post it to the lab",
  clinic: "Your sample is taken at a clinic",
  home_visit: "A nurse visits you at home and takes your blood",
  self_arranged:
    "You find someone to take your blood. This price does not cover it",
};

export const routeShortLabel = (offer: RouteOffer): string =>
  SHORT_LABELS[offer.route];

export const routeDetail = (offer: RouteOffer): string =>
  ROUTE_DETAILS[offer.route];

/** "£64.00", "From £119.00", or words when no whole price is known. */
export const routePriceText = (offer: RouteOffer): string =>
  offer.total == null
    ? "Price not stated"
    : `${offer.cost === "from" ? "From " : ""}£${offer.total.toFixed(2)}`;

/** What makes up a route's price, or what the price leaves out. */
export function routeNote(offer: RouteOffer, testPrice: number): string | null {
  if (offer.cost === "not_stated") return "Collection fee not stated";
  const review =
    offer.total == null ? 0 : pence(offer.total - testPrice - (offer.fee ?? 0));
  const parts = [`${formatFeeAmount(testPrice)} test`];
  if (offer.cost === "added" && offer.fee)
    parts.push(`${formatFeeAmount(offer.fee)} ${FEE_NAMES[offer.route]}`);
  if (offer.cost === "from" && offer.fee)
    parts.push(`${FEE_NAMES[offer.route]} from ${formatFeeAmount(offer.fee)}`);
  if (review > 0) parts.push(`${formatFeeAmount(review)} clinical review`);
  const sum = parts.length > 1 ? parts.join(" + ") : null;
  if (offer.cost === "not_included")
    return sum ? `${sum}. Blood draw not included` : "Blood draw not included";
  if (sum) return sum;
  if (offer.route === "home_kit") return null;
  return offer.label === "Clinic visit"
    ? "Clinic visit included"
    : "Blood draw included";
}

/** A test, or one listing of it, as any surface that shows its price holds it. */
export interface PricedTest {
  /** The provider's price for the test alone. */
  price?: number | null;
  is_addon?: boolean | null;
  /** Cheapest first. Null or empty when the routes are not known. */
  collection_routes: readonly RouteOffer[] | null;
}

export interface PriceHeadline {
  /** The amount to show and to sort by. Null when no price is stated. */
  amount: number | null;
  /** "£64.00", "From £119.00" or "Price not stated". */
  text: string;
  /** The collection route this price buys. */
  label: string;
  shortLabel: string;
  note: string | null;
}

/**
 * The price a test shows: its cheapest route, named. When the provider gives
 * no fee for that route the test price is shown and the note says so.
 */
export function priceHeadline(test: PricedTest): PriceHeadline {
  const price = positive(test.price);
  if (price == null) {
    const label = "Collection not stated";
    return {
      amount: null,
      text: "Price not stated",
      label,
      shortLabel: label,
      note: null,
    };
  }
  if (test.is_addon) {
    return {
      amount: price,
      text: `£${price.toFixed(2)}`,
      label: "Add-on to a main test",
      shortLabel: "Add-on price",
      note: null,
    };
  }
  const best = test.collection_routes?.[0];
  if (!best) {
    const label = "Collection not stated";
    return {
      amount: price,
      text: `£${price.toFixed(2)}`,
      label,
      shortLabel: label,
      note: "Collection fee not stated",
    };
  }
  return {
    amount: best.total ?? price,
    text: best.total == null ? `£${price.toFixed(2)}` : routePriceText(best),
    label: best.label,
    shortLabel: routeShortLabel(best),
    note: routeNote(best, price),
  };
}

/**
 * The lowest price that covers taking the sample, for "lowest price" labels
 * and rankings: a price without the blood draw is not comparable. Null when
 * the provider states none.
 */
export function wholePrice(test: PricedTest): number | null {
  if (positive(test.price) == null || test.is_addon) return null;
  const covered = test.collection_routes?.find(
    (offer) => offer.cost !== "not_included" && offer.total != null,
  );
  return covered?.total ?? null;
}

/** The routes a test's price does not buy, each with its own whole price. */
export const otherRoutes = (test: PricedTest): readonly RouteOffer[] =>
  positive(test.price) == null || test.is_addon
    ? []
    : (test.collection_routes?.slice(1) ?? []);

const PLACES: Record<CollectionRouteKey, string> = {
  home_kit: "home kit",
  clinic: "clinic",
  home_visit: "nurse home visit",
  self_arranged: "your own blood draw",
};

/** Every place the sample can be taken: "Home kit, clinic or nurse home visit". */
export function routeSummary(
  routes: readonly RouteOffer[] | null | undefined,
): string | null {
  if (!routes?.length) return null;
  if (routes.length === 1) return routes[0].label;
  const places = ROUTE_ORDER.filter((key) =>
    routes.some((offer) => offer.route === key),
  ).map((key) => PLACES[key]);
  const text = `${places.slice(0, -1).join(", ")} or ${places[places.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
