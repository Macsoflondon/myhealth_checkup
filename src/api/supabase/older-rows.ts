/**
 * Paging by "older than the last row shown". A page number would skip or
 * repeat rows, because new ones arrive at the top while an admin reads.
 */

/** The last row of a page: its time, and its id for rows of the same moment. */
export interface Cursor {
  at: string;
  id: string;
}

export interface Page<Row> {
  /** Rows that match, however many are listed. Counted for the first page. */
  total: number;
  rows: Row[];
  /** Where the next page starts. Null: this was the last. */
  next: Cursor | null;
}

/** The part of a Supabase query this adds to. */
interface Orderable<Q> {
  order(column: string, options: { ascending: boolean }): Q;
  limit(count: number): Q;
  lte(column: string, value: string): Q;
  or(filters: string): Q;
}

/**
 * Newest first, `limit` rows, after the cursor. The plain `lte` lets the
 * database start from its time index. Both cursor values come from a row we
 * read, never from what someone typed.
 */
export function olderRows<Q extends Orderable<Q>>(
  query: Q,
  time: string,
  before: Cursor | null,
  limit: number,
): Q {
  const newest = query
    .order(time, { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (!before) return newest;
  const at = `"${before.at}"`;
  return newest
    .lte(time, before.at)
    .or(`${time}.lt.${at},and(${time}.eq.${at},id.lt.${before.id})`);
}

export function toPage<Row extends { id: string }>(
  rows: Row[],
  total: number | null,
  limit: number,
  timeOf: (row: Row) => string,
): Page<Row> {
  const last = rows.at(-1);
  return {
    total: total ?? rows.length,
    rows,
    next:
      last && rows.length === limit ? { at: timeOf(last), id: last.id } : null,
  };
}
