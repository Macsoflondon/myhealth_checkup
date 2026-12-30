/**
 * Qualified booking-link clicks, the same rule the database reports use:
 * a click is left out when it was flagged as automated at ingest, or when it
 * falls in a page sweep (10 or more clicks from one page within 120 seconds).
 */
export interface ClickRow {
  click_id: string;
  clicked_at: string;
  provider_id: string;
  test_id: string | null;
  source_page: string;
  placement: string;
  destination_host: string;
  traffic_flag: string | null;
}

export const SWEEP_WINDOW_MS = 120_000;
export const SWEEP_MIN_CLICKS = 10;

export function qualifiedClicks<T extends ClickRow>(rows: readonly T[]): T[] {
  const byPage = new Map<string, Array<{ row: T; at: number }>>();
  for (const row of rows) {
    const list = byPage.get(row.source_page) ?? [];
    list.push({ row, at: Date.parse(row.clicked_at) });
    byPage.set(row.source_page, list);
  }
  const swept = new Set<string>();
  for (const list of byPage.values()) {
    list.sort((a, b) => a.at - b.at);
    let end = 0;
    for (let start = 0; start < list.length; start++) {
      const from = list[start]!.at;
      if (end < start) end = start;
      while (
        end + 1 < list.length &&
        list[end + 1]!.at <= from + SWEEP_WINDOW_MS
      )
        end++;
      if (end - start + 1 < SWEEP_MIN_CLICKS) continue;
      // Every click from this one to 120 seconds later is part of the sweep.
      for (let i = start; i <= end; i++) swept.add(list[i]!.row.click_id);
    }
  }
  return rows.filter(
    (row) => row.traffic_flag === null && !swept.has(row.click_id),
  );
}

/** The page path only: a query string can carry what a visitor searched for. */
export function pagePathOnly(sourcePage: string): string {
  const cut = sourcePage.search(/[?#]/);
  return (cut === -1 ? sourcePage : sourcePage.slice(0, cut)).slice(0, 300);
}
