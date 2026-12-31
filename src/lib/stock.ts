/**
 * Stock, as the listing gives it (unified_provider_tests.in_stock): false is
 * sold out at the provider, true is in stock, null is not known. Only false
 * changes what a page shows or ranks.
 */
export const SOLD_OUT_LABEL = "Sold out at the provider";

export interface StockRow {
  in_stock?: boolean | null;
}

/** True only when the listing says the test is sold out. */
export const isSoldOut = (row: StockRow | null | undefined): boolean =>
  row?.in_stock === false;

/**
 * What an offer in a page's structured data may say about stock: something
 * only when it is known. Spread the answer into the offer.
 */
export const offerAvailability = (
  inStock: boolean | null | undefined,
): { availability?: string } =>
  typeof inStock === "boolean"
    ? { availability: `https://schema.org/${inStock ? "InStock" : "SoldOut"}` }
    : {};

/** The tests a ranking may use: every row the listing does not mark sold out. */
export function inStockOnly<T extends StockRow>(rows: readonly T[]): T[] {
  return rows.filter((row) => !isSoldOut(row));
}

/** The ids of the sold-out tests among rows that carry `id` and `in_stock`. */
export function soldOutIds(
  rows: readonly { id?: unknown; in_stock?: boolean | null }[],
): string[] {
  return rows.flatMap((row) =>
    isSoldOut(row) && typeof row.id === "string" && row.id !== ""
      ? [row.id]
      : [],
  );
}

/**
 * The same order with the sold-out tests moved to the end. A listing keeps
 * them, so a visitor who looks for one finds it, but "lowest price first"
 * never opens with a price nobody can pay today.
 */
export function soldOutLast<T>(
  rows: readonly T[],
  soldOut: (row: T) => boolean,
): T[] {
  return [
    ...rows.filter((row) => !soldOut(row)),
    ...rows.filter((row) => soldOut(row)),
  ];
}
