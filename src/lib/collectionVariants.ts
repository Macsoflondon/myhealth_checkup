/**
 * Listings of a test.
 *
 * A test sold both as a home kit and as a blood draw is two different things
 * to buy, so grids list it twice: one card for the kit and one for the blood
 * draw. A surface with one card per test shows every route on that card.
 */
import type { RouteOffer } from "@/lib/collection-routes";

export interface TestListing {
  /** Unique per card: `<test id>::<route>`, or the bare id for a single card. */
  listingId: string;
  /** The routes this card covers, cheapest first. */
  routes: readonly RouteOffer[];
}

/** One listing for the home kit and one for the blood draw. */
export function testListings(
  id: string,
  routes: readonly RouteOffer[],
): TestListing[] {
  const kit = routes.filter((offer) => offer.route === "home_kit");
  const draw = routes.filter((offer) => offer.route !== "home_kit");
  return kit.length > 0 && draw.length > 0
    ? [
        { listingId: `${id}::home_kit`, routes: kit },
        { listingId: `${id}::blood_draw`, routes: draw },
      ]
    : [{ listingId: id, routes }];
}

/** Every route, with the home kit as the headline, for pages about home kits. */
export function homeKitFirst(routes: readonly RouteOffer[]): RouteOffer[] {
  return [
    ...routes.filter((offer) => offer.route === "home_kit"),
    ...routes.filter((offer) => offer.route !== "home_kit"),
  ];
}

/**
 * Strip the `::route` suffix a listing adds, returning the real catalogue row
 * id. Shareable surfaces (compare URLs, database lookups) must only ever carry
 * this id, because a listing id resolves to nothing on reload.
 */
export function baseTestId(id: string): string {
  const separator = id.indexOf("::");
  return separator === -1 ? id : id.slice(0, separator);
}
