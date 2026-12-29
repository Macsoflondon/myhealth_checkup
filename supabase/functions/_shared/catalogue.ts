// Every listed test, read from unified_provider_tests for the AI features.
//
// A copy is held for five minutes in each running instance, so visitors who
// follow each other do not wait for the same read. Prices change every six
// hours at most, and the pages read the live price again before they show a
// test. When a read fails, a copy up to an hour old still gives an answer.
import { restHeaders } from "./rest-headers.ts";
import type { CatalogueTest } from "./test-match.ts";

export interface CatalogueStore {
  url: string;
  key: string;
  fetch?: typeof fetch;
}

const PAGE = 1000;
const MAX_PAGES = 10;
const FRESH_MS = 5 * 60 * 1000;
const USABLE_MS = 60 * 60 * 1000;
const READ_TIMEOUT_MS = 4_000;

async function readAll<T>(store: CatalogueStore, columns: string) {
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = new URLSearchParams({
      select: columns.replace(/\s+/g, ""),
      order: "id",
      limit: String(PAGE),
      offset: String(page * PAGE),
    });
    const response = await (store.fetch ?? fetch)(
      `${store.url}/rest/v1/unified_provider_tests?${query}`,
      { headers: restHeaders(store.key), signal },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Catalogue read failed: ${response.status}`);
    }
    const batch = (await response.json()) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  if (rows.length === 0) throw new Error("Catalogue read returned no tests");
  return rows;
}

/** A reader for these view columns, with its own held copy. */
export function catalogueReader<T extends CatalogueTest>(columns: string) {
  let held: { at: number; rows: T[] } | null = null;
  return async (store: CatalogueStore, now = Date.now()): Promise<T[]> => {
    if (held && now - held.at < FRESH_MS) return held.rows;
    try {
      const rows = await readAll<T>(store, columns);
      held = { at: now, rows };
      return rows;
    } catch (error) {
      if (held && now - held.at < USABLE_MS) return held.rows;
      throw error;
    }
  };
}
