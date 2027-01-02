/**
 * Why a search found a test, and the order that follows from it: a provider
 * or a test named for the words first, then the tests that list them among
 * what they measure, then the tests that only mention them. Within each,
 * add-ons come after the tests, cheapest first.
 *
 * By price alone a search for "vitamin d" opened on a ferritin test, and one
 * for "psa" on a £12 add-on nobody can buy alone (live rows, 01/01/2027).
 */
export const SEARCH_MATCHES = [
  "provider",
  "name",
  "measures",
  "mentions",
] as const;
export type SearchMatch = (typeof SEARCH_MATCHES)[number];

const rankOf = (match: SearchMatch | undefined): number =>
  match ? SEARCH_MATCHES.indexOf(match) : SEARCH_MATCHES.length;

/** Rows as a search answers them: best match, then tests, then price. */
export function bestMatchFirst<
  T extends { id: string; search_match: SearchMatch },
>(
  rows: readonly T[],
  {
    isAddon,
    price,
  }: { isAddon: (row: T) => boolean; price: (row: T) => number | null },
): T[] {
  return [...rows].sort(
    (a, b) =>
      rankOf(a.search_match) - rankOf(b.search_match) ||
      Number(isAddon(a)) - Number(isAddon(b)) ||
      // Two tests with no price: Infinity less Infinity is not a number.
      (price(a) ?? Number.MAX_VALUE) - (price(b) ?? Number.MAX_VALUE) ||
      (a.id < b.id ? -1 : 1),
  );
}

export interface MatchGroup<T> {
  /** Absent for rows that no search found. */
  match: SearchMatch | undefined;
  rows: T[];
}

/** The rows under each reason, in order, each in the order given. */
export function groupByMatch<T>(
  rows: readonly T[],
  matchOf: (row: T) => SearchMatch | undefined,
): MatchGroup<T>[] {
  return [...SEARCH_MATCHES, undefined].flatMap((match) => {
    const own = rows.filter((row) => matchOf(row) === match);
    return own.length > 0 ? [{ match, rows: own }] : [];
  });
}

/**
 * The same rows with each reason's together, so a sold-out test ends its own
 * group and "Show more" never adds a card above one already on screen.
 */
export const inMatchOrder = <T>(
  rows: readonly T[],
  matchOf: (row: T) => SearchMatch | undefined,
): T[] => groupByMatch(rows, matchOf).flatMap((group) => group.rows);
