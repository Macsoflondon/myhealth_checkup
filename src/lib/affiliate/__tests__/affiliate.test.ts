import { describe, expect, it, vi } from "vitest";
import {
  appendClickId,
  handleAffiliateAnchorClick,
  inferPlacement,
  sanitiseSourcePage,
  type AffiliateClickPayload,
} from "../affiliate-tracking";
import { providerForHost } from "../affiliate-config";
import {
  normaliseStatus,
  parseConversionsCsv,
  parseDate,
  parseMoney,
  splitCsv,
} from "../parse-conversions-csv";

const CID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("affiliate config", () => {
  it("maps hosts and subdomains to providers", () => {
    expect(providerForHost("www.medichecks.com")).toBe("medichecks");
    expect(providerForHost("evilmedichecks.com")).toBeNull();
  });
});

describe("appendClickId", () => {
  it("leaves the URL unchanged when no parameter is configured", () => {
    expect(appendClickId("https://medichecks.com/a", "medichecks", CID)).toBe(
      "https://medichecks.com/a",
    );
  });
  it("adds the configured parameter", () => {
    const out = appendClickId("https://x.com/a?b=1", "p", CID, {
      p: { hosts: ["x.com"], subIdParam: "clickref" },
    });
    expect(new URL(out).searchParams.get("clickref")).toBe(CID);
    expect(new URL(out).searchParams.get("b")).toBe("1");
  });
});

describe("source page and placement", () => {
  it("strips query strings and hashes", () => {
    expect(sanitiseSourcePage("/compare?q=x#y")).toBe("/compare");
  });
  it("infers placement from the route", () => {
    expect(inferPlacement("/provider/randox/tests/abc")).toBe("detail");
    expect(inferPlacement("/compare")).toBe("comparison");
    expect(inferPlacement("/find-test")).toBe("quiz");
  });
});

describe("handleAffiliateAnchorClick", () => {
  it("logs provider links with declared placement, no personal data", () => {
    document.body.innerHTML = `<div><a data-affiliate-placement="card" href="https://www.randoxhealth.com/x?utm=1">Book</a></div>`;
    const a = document.querySelector("a")!;
    const send = vi.fn<(p: AffiliateClickPayload) => void>();
    const p = handleAffiliateAnchorClick(a, "/tests?secret=1", send);
    expect(p).toMatchObject({
      provider_id: "randox",
      test_id: null,
      placement: "card",
      source_page: "/tests",
      destination_host: "www.randoxhealth.com",
    });
    expect(Object.keys(p!).sort()).toEqual([
      "click_id",
      "destination_host",
      "placement",
      "provider_id",
      "source_page",
      "test_id",
    ]);
    expect(send).toHaveBeenCalledOnce();
  });
  it("ignores non-provider links", () => {
    document.body.innerHTML = `<a href="https://example.com">x</a>`;
    expect(
      handleAffiliateAnchorClick(document.querySelector("a")!, "/", vi.fn()),
    ).toBeNull();
  });
  it("opens the test the link shows now, not the one it showed at the last click", () => {
    const first = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const second = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    for (const direct of [true, false]) {
      document.body.innerHTML = `<a ${direct ? "data-affiliate-direct" : ""} data-affiliate-test-id="${first}" href="https://www.medichecks.com/first">Book</a>`;
      const a = document.querySelector("a")!;
      handleAffiliateAnchorClick(a, "/", vi.fn());
      const opened = a.href;
      // The same link again: one address, nothing stacked on it.
      handleAffiliateAnchorClick(a, "/", vi.fn());
      expect(a.href).toBe(opened);

      // React keeps the element and writes the next test's address into it.
      a.setAttribute("href", "https://www.randoxhealth.com/second");
      a.dataset.affiliateTestId = second;
      const click = handleAffiliateAnchorClick(a, "/", vi.fn());
      expect(click).toMatchObject({
        provider_id: "randox",
        test_id: second,
        destination_host: "www.randoxhealth.com",
      });
      if (direct) expect(a.href).toBe("https://www.randoxhealth.com/second");
      else expect(new URL(a.href).searchParams.get("test")).toBe(second);
    }
  });
  it("never throws when sending fails", () => {
    document.body.innerHTML = `<a href="https://medichecks.com/x">x</a>`;
    const a = document.querySelector("a")!;
    expect(() =>
      handleAffiliateAnchorClick(a, "/", () => {
        throw new Error("down");
      }),
    ).not.toThrow();
    expect(a.href).toBe("https://medichecks.com/x");
  });
});

describe("conversion CSV parsing", () => {
  it("splits quoted fields", () => {
    expect(splitCsv('a,"b,""c"""\r\n1,2')).toEqual([
      ["a", 'b,"c"'],
      ["1", "2"],
    ]);
  });
  it("normalises status, money and UK dates", () => {
    expect(normaliseStatus("Approved")).toBe("confirmed");
    expect(normaliseStatus("declined")).toBe("reversed");
    expect(normaliseStatus("weird")).toBeNull();
    expect(parseMoney("£1,234.567")).toBe(1234.57);
    expect(parseDate("31/01/2026")).toBe("2026-01-31T00:00:00.000Z");
    expect(parseDate("31/02/2026")).toBeNull();
  });
  it("reads a sale's date as UK time, whatever the admin's own time zone", () => {
    // Winter and summer dates with no time are that day's start in London.
    expect(parseDate("31/01/2026")).toBe("2026-01-31T00:00:00.000Z");
    expect(parseDate("30/06/2026")).toBe("2026-06-29T23:00:00.000Z");
    expect(parseDate("2026-06-30")).toBe("2026-06-29T23:00:00.000Z");
    // A late evening sale in summer stays on its own day.
    expect(parseDate("30/06/2026 23:30")).toBe("2026-06-30T22:30:00.000Z");
    expect(parseDate("2026-06-30 23:30")).toBe("2026-06-30T22:30:00.000Z");
    expect(parseDate("2026-06-30T23:30:15")).toBe("2026-06-30T22:30:15.000Z");
    // The hour after the clocks go forward (29 March 2026, 01:00 GMT).
    expect(parseDate("29/03/2026 03:00")).toBe("2026-03-29T02:00:00.000Z");
    // A two-digit year is day first too. The browser's parser read this as
    // 7 January.
    expect(parseDate("01/07/26")).toBe("2026-06-30T23:00:00.000Z");
    expect(parseDate(" 1/7/2026 ")).toBe("2026-06-30T23:00:00.000Z");
  });
  it("keeps an instant that names its zone", () => {
    expect(parseDate("2026-06-30T23:30:00Z")).toBe("2026-06-30T23:30:00.000Z");
    expect(parseDate("2026-06-30T23:30:00+02:00")).toBe(
      "2026-06-30T21:30:00.000Z",
    );
  });
  it("refuses a date it cannot read for certain", () => {
    for (const text of [
      "31/02/2026",
      "13/13/2026",
      "30/06/2026 24:00",
      "30/06/2026 10:61",
      "June 30, 2026",
      "30 Jun 2026",
      "06-30-2026",
      "2026/06/30",
      "1751327400",
      "yesterday",
      "",
    ])
      expect(parseDate(text), text).toBeNull();
  });
  it("names an amount it cannot read, and never stores it as unknown", () => {
    const csv =
      "reference,date,order value,commission\n" +
      "R1,01/02/2026,€100.00,5\nR2,01/02/2026,100,5 USD\nR3,01/02/2026,,\nR4,01/02/2026,£100,£5.50";
    const { rows, errors } = parseConversionsCsv(csv, "medichecks");
    expect(errors).toEqual([
      'Row 2: order value "€100.00" is not an amount in pounds.',
      'Row 3: commission "5 USD" is not an amount in pounds.',
    ]);
    expect(rows.map((r) => [r.network_reference, r.commission_gbp])).toEqual([
      ["R3", null],
      ["R4", 5.5],
    ]);
  });
  it("never reads a decimal comma as thousands, nor another currency as pounds", () => {
    expect(
      ["12,50", "1.234,50", "1e3", "0x10", "£", "-"].map(parseMoney),
    ).toEqual([null, null, null, null, null, null]);
    expect(["12.5", "£1,234", "-3.20", "GBP 7", "0"].map(parseMoney)).toEqual([
      12.5, 1234, -3.2, 7, 0,
    ]);
    const { rows, errors } = parseConversionsCsv(
      "reference,date,commission,Commission Currency\nR1,01/02/2026,5,EUR\nR2,01/02/2026,5,gbp\nR3,01/02/2026,5,",
      "medichecks",
    );
    expect(errors).toEqual(["Row 2: its amounts are in EUR, not pounds."]);
    expect(rows.map((r) => r.network_reference)).toEqual(["R2", "R3"]);
  });
  it("maps network aliases and uses the chosen provider", () => {
    const csv = `Order ID,SubID,Status,Sale Amount,Commission,Date\nR1,${CID},approved,100,10,01/02/2026\nR2,,pending,50,5,02/02/2026`;
    const { rows, errors } = parseConversionsCsv(csv, "medichecks");
    expect(errors).toEqual([]);
    expect(rows[0]).toEqual({
      click_id: CID,
      provider_id: "medichecks",
      network_reference: "R1",
      status: "confirmed",
      order_value_gbp: 100,
      commission_gbp: 10,
      converted_at: "2026-02-01T00:00:00.000Z",
    });
    expect(rows[1].click_id).toBeNull();
  });
  it("reports missing columns and bad rows", () => {
    expect(parseConversionsCsv("foo\n1", "x").errors.length).toBeGreaterThan(0);
    const r = parseConversionsCsv("reference,date\nR1,notadate", "x");
    expect(r.rows).toEqual([]);
    expect(r.errors[0]).toMatch(/Row 2/);
  });
});
