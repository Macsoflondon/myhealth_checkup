import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";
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

describe("csv", () => {
  it("quotes, escapes and writes lists as JSON", () => {
    expect(
      toCsv(
        [
          { a: 'He said "hi"', b: ["x", "y"], c: null },
          { a: "plain", b: 1.5, c: true },
        ],
        ["a", "b", "c"],
      ),
    ).toBe('a,b,c\r\n"He said ""hi""","[""x"",""y""]",\r\nplain,1.5,true\r\n');
  });

  it("neutralises cells a spreadsheet would run as a formula", () => {
    expect(
      toCsv([{ a: "=HYPERLINK(1)" }, { a: "+44" }, { a: -5 }], ["a"]),
    ).toBe("a\r\n'=HYPERLINK(1)\r\n'+44\r\n-5\r\n");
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
