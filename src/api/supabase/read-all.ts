import { toReadError } from "@/lib/admin/read-error";

const PAGE = 1000;

interface Page {
  data: unknown[] | null;
  error: { message: string; code?: string } | null;
}

/**
 * Reads every row, 1,000 at a time: Supabase returns no more in one answer and
 * says nothing about the rest. `page` must sort by a unique column.
 */
export async function readAll<Row>(
  page: (from: number, to: number) => PromiseLike<Page>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw toReadError(error);
    rows.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < PAGE) return rows;
  }
}
