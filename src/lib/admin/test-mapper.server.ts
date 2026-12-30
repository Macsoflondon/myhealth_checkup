import {
  countUnmappedTests,
  type ActiveTestKey,
  type MappingKey,
  type UnmappedTestCount,
} from "./unmapped-tests";

const PAGE = 1000;
const MAX_PAGES = 20;

/** Reads every row of a query in pages of 1,000 (the API's row cap). */
async function readAll<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: unknown;
  }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let index = 0; index < MAX_PAGES; index++) {
    const { data, error } = await page(index * PAGE, index * PAGE + PAGE - 1);
    if (error) throw new Error("Catalogue read failed");
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function readUnmappedTestCount(): Promise<UnmappedTestCount> {
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const [tests, mappings] = await Promise.all([
    readAll<ActiveTestKey>((from, to) =>
      supabaseAdmin
        .from("provider_tests")
        .select("id, provider_id, test_name")
        .eq("is_active", true)
        .order("id")
        .range(from, to),
    ),
    readAll<MappingKey>((from, to) =>
      supabaseAdmin
        .from("provider_test_mapping")
        .select("provider_test_uuid, provider_id, provider_test_name")
        .order("id")
        .range(from, to),
    ),
  ]);
  return countUnmappedTests(tests, mappings);
}
