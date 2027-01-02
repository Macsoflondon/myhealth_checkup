import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: db.from },
}));

import { readExport, runAdminSearch } from "./control-data.server";
import { queryStub } from "@/test/query-stub";
import {
  pagePathOnly,
  qualifiedClicks,
  type ClickRow,
} from "./qualified-clicks";
import { EXPORT_DATASETS } from "./control-data";

const click = (
  id: string,
  at: string,
  extra: Partial<ClickRow> = {},
): ClickRow => ({
  click_id: id,
  clicked_at: at,
  provider_id: "medichecks",
  test_id: null,
  source_page: "/compare",
  placement: "card",
  destination_host: "medichecks.com",
  traffic_flag: null,
  ...extra,
});

describe("qualified clicks", () => {
  it("leaves out clicks flagged as automated", () => {
    const rows = [
      click("a", "2026-12-01T10:00:00Z"),
      click("b", "2026-12-01T11:00:00Z", { traffic_flag: "bot_ua" }),
    ];
    expect(qualifiedClicks(rows).map((r) => r.click_id)).toEqual(["a"]);
  });

  it("leaves out a page sweep of 10 clicks within 120 seconds, and keeps 9", () => {
    const burst = (n: number, page: string) =>
      Array.from({ length: n }, (_, i) =>
        click(
          `${page}-${i}`,
          new Date(
            Date.parse("2026-12-01T10:00:00Z") + i * 10_000,
          ).toISOString(),
          {
            source_page: page,
          },
        ),
      );
    expect(qualifiedClicks(burst(10, "/swept"))).toHaveLength(0);
    expect(qualifiedClicks(burst(9, "/fine"))).toHaveLength(9);
    // Ten clicks spread over more than 120 seconds are not a sweep.
    const slow = Array.from({ length: 10 }, (_, i) =>
      click(
        `s${i}`,
        new Date(Date.parse("2026-12-01T10:00:00Z") + i * 20_000).toISOString(),
      ),
    );
    expect(qualifiedClicks(slow)).toHaveLength(10);
  });

  it("keeps only the page path", () => {
    expect(pagePathOnly("/search?q=my+symptoms#top")).toBe("/search");
    expect(pagePathOnly("/compare")).toBe("/compare");
  });
});

describe("export column lists", () => {
  it("never include an address, user agent or user id column", () => {
    for (const dataset of Object.values(EXPORT_DATASETS))
      for (const column of dataset.columns)
        expect(column).not.toMatch(
          /(^|_)(ip|user_agent|user_id|email|phone|acknowledged_by|approved_by)($|_)/,
        );
  });
});

/**
 * A table as Postgres serves it: rows that tie on the requested order come
 * back in any order, a different one on each request, and `arrives` is
 * written between the first page and the second.
 */
function shiftingTable(
  rows: Record<string, unknown>[],
  arrives: Record<string, unknown>,
) {
  let request = 0;
  return () => {
    const order: [string, boolean][] = [];
    let before: [string, string] | null = null;
    const query = {
      select: () => query,
      lte: (column: string, value: string) => {
        before = [column, value];
        return query;
      },
      order: (column: string, options?: { ascending: boolean }) => {
        order.push([column, options?.ascending !== false]);
        return query;
      },
      range: (from: number, to: number) => {
        request += 1;
        const flip = request % 2 === 0 ? -1 : 1;
        const all = (request > 1 ? [...rows, arrives] : rows)
          .filter((r) => !before || String(r[before[0]]) <= before[1])
          .sort((a, b) => {
            for (const [column, ascending] of order) {
              const by = String(a[column]).localeCompare(String(b[column]));
              if (by !== 0) return ascending ? by : -by;
            }
            return flip * String(a["n"]).localeCompare(String(b["n"]));
          });
        return Promise.resolve({ data: all.slice(from, to + 1), error: null });
      },
    };
    return query;
  };
}

describe("reading an export in pages", () => {
  beforeEach(() => db.from.mockReset());

  it.each([
    ["scraper_alerts", "created_at", "id"],
    ["qualified_clicks", "clicked_at", "click_id"],
  ] as const)(
    "%s: no row twice and none missed at a page edge",
    async (dataset, time, id) => {
      // Rows 995 to 1,004 share one time, across the edge of the first page.
      const rows = Array.from({ length: 1_500 }, (_, n) => ({
        [id]: `row-${String((n * 7) % 1_500).padStart(4, "0")}`,
        [time]: new Date(
          Date.UTC(2026, 5, 1) - (n >= 995 && n < 1_005 ? 995 : n) * 3_600_000,
        ).toISOString(),
        source_page: `/page-${n}`,
        traffic_flag: null,
        n: String(n).padStart(4, "0"),
      }));
      const arrives = {
        ...rows[0],
        [id]: "row-late",
        [time]: "2099-01-01T00:00:00.000Z",
        n: "late",
      };
      db.from.mockImplementation(shiftingTable(rows, arrives));
      const { rows: read } = await readExport(dataset);
      expect(read).toHaveLength(1_500);
      expect(new Set(read.map((r) => r[id])).size).toBe(1_500);
    },
  );
});

describe("search results", () => {
  it("name the provider and the kind of alert, not what is stored", async () => {
    const rows: Record<string, unknown[]> = {
      provider_tests: [
        { id: "t", provider_id: "lola-health", test_name: "Iron", price: 39 },
      ],
      scraper_alerts: [
        {
          id: "a",
          provider_id: "network:3fa9c2d4e1b0",
          alert_type: "denied_call_burst",
          severity: "warning",
          message: "7 refused calls",
          acknowledged: false,
        },
      ],
    };
    db.from.mockImplementation((table: string) =>
      queryStub(() => ({ data: rows[table] ?? [], error: null })).from(table),
    );
    const groups = await runAdminSearch("iron");
    const details = groups.flatMap((g) => g.hits.map((hit) => hit.detail));
    expect(details).toEqual([
      "Lola Health, £39.00",
      "Network 3fa9c2d4e1b0, Many refused calls, warning, open",
    ]);
  });
});
