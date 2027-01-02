// Every row of a read, a page at a time. The database's REST service answers
// with at most 1,000 rows, whatever .limit() asks for, and says nothing about
// the rest. The query must have a fixed order that ends in a unique column,
// or two pages can hold the same row and miss another.
//
// Imports nothing, so the functions, the MCP tools and Vitest load it.

export const PAGE_ROWS = 1_000;
/** A read that is still full after this many pages is a fault, not a table. */
const MAX_PAGES = 50;

export interface RowsPage {
  data: unknown;
  error: unknown;
}

/**
 * Reads pages with .range(from, to) until one comes back short. Throws the
 * database's error, or an error when the read does not end: a short list is
 * never handed over as the whole one.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<RowsPage>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let n = 0; n < MAX_PAGES; n++) {
    const { data, error } = await page(n * PAGE_ROWS, (n + 1) * PAGE_ROWS - 1);
    if (error) throw error;
    const batch = Array.isArray(data) ? (data as T[]) : [];
    rows.push(...batch);
    if (batch.length < PAGE_ROWS) return rows;
  }
  throw new Error("The read did not end: too many rows.");
}
