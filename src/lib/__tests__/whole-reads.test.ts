import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

/**
 * The REST service answers with at most 1,000 rows. These two reads asked for
 * 5,000 and 2,000 in one request, so a longer list would have been cut.
 */
const table = vi.hoisted(() => ({
  size: 0,
  failsFrom: Infinity,
  priced: [] as unknown[],
}));

const rangeOf = (calls: StubCall[]) =>
  calls.find(([method]) => method === "range")?.[1] as
    [number, number] | undefined;
const stub = queryStub((_name, calls) => {
  const [from, to] = rangeOf(calls) ?? [0, 999];
  if (from >= table.failsFrom)
    return { data: null, error: { message: "down" } };
  const length = Math.max(0, Math.min(table.size, to + 1, from + 1000) - from);
  return {
    data: Array.from({ length }, (_, i) => ({
      id: `t-${from + i}`,
      label: `label-${from + i}`,
      test_name: "Cholesterol test",
      is_addon: false,
    })),
    error: null,
  };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (name: string) => stub.from(name) },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (name: string) => stub.from(name) },
}));
vi.mock("@/lib/viewPricing", () => ({
  priceRows: async (rows: unknown[]) => {
    table.priced = rows;
    return rows;
  },
}));
vi.mock("@/services/sold-out-tests", () => ({
  withoutSoldOut: async (rows: unknown[]) => rows,
}));

import { readJunkScrapeLabels } from "@/lib/admin/control-data.server";
import { educationalPanelQuery } from "@/services/educational-test-catalogue";

type AnyQueryFn = () => Promise<unknown[]>;
const reads: [string, string, () => Promise<unknown[]>][] = [
  ["the junk label list", "known_scrape_junk_labels", readJunkScrapeLabels],
  [
    "the guides' catalogue",
    "unified_provider_tests",
    async () => {
      await (
        educationalPanelQuery("lipid-profile").queryFn as unknown as AnyQueryFn
      )();
      return table.priced;
    },
  ],
];

beforeEach(() => {
  stub.queries.length = 0;
  table.failsFrom = Infinity;
  table.priced = [];
});

describe.each(reads)("%s", (_title, name, read) => {
  it.each([0, 999, 1_000, 1_001, 2_500])("holds all %i rows", async (size) => {
    table.size = size;
    const rows = await read();
    expect(rows).toHaveLength(size);
    expect(new Set(rows.map((row) => JSON.stringify(row))).size).toBe(size);
    for (const query of stub.queries.filter((q) => q.table === name))
      if (rangeOf(query.calls))
        expect(query.calls.map(([method]) => method)).toContain("order");
  });

  it("fails whole when its second page fails", async () => {
    table.size = 2_500;
    table.failsFrom = 1_000;
    await expect(read()).rejects.toBeTruthy();
    expect(table.priced).toEqual([]);
  });
});
