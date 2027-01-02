import { describe, expect, it } from "vitest";
import { parseConversionsCsv, parseMoney } from "../parse-conversions-csv";
import { londonDayStart, nextLondonDayStart } from "../london-day";

const CLICK = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("conversion CSV dedup and provider check", () => {
  it("joins two rows of one conversion and reports how many", () => {
    const csv =
      "Order ID,Status,Commission,Date\nR1,pending,5,01/02/2026\nR2,pending,1,01/02/2026\nR1,approved,7,03/02/2026";
    const r = parseConversionsCsv(csv, "medichecks");
    expect(r.duplicatesJoined).toBe(1);
    expect(r.rows).toHaveLength(2);
    expect(r.rows.find((x) => x.network_reference === "R1")).toMatchObject({
      status: "confirmed",
      commission_gbp: 7,
    });
  });
  it("keeps what the newest row leaves out, whichever way the file is sorted", () => {
    const sale = `R1,${CLICK},pending,42,5,01/02/2026`;
    const changed = "R1,,,,6,02/02/2026";
    const settled = "R1,,approved,,,03/02/2026";
    for (const lines of [
      [sale, changed, settled],
      [settled, sale, changed],
      [settled, changed, sale],
    ]) {
      const { rows } = parseConversionsCsv(
        ["Order ID,SubID,Status,Sale Amount,Commission,Date", ...lines].join(
          "\n",
        ),
        "medichecks",
      );
      expect(rows).toEqual([
        {
          click_id: CLICK,
          provider_id: "medichecks",
          network_reference: "R1",
          status: "confirmed",
          order_value_gbp: 42,
          commission_gbp: 6,
          converted_at: "2026-02-03T00:00:00.000Z",
        },
      ]);
    }
  });
  it("leaves a status the file does not give to the import", () => {
    const status = (csv: string) =>
      parseConversionsCsv(csv, "medichecks").rows.map((row) => row.status);
    expect(status("reference,date,commission\nR1,01/02/2026,5")).toEqual([
      null,
    ]);
    expect(status("reference,date,status\nR1,01/02/2026,")).toEqual([null]);
  });
  it("treats the same reference for different providers as distinct", () => {
    const csv =
      "provider,reference,date\nmedichecks,R1,01/02/2026\nrandox,R1,01/02/2026";
    expect(parseConversionsCsv(csv, null).duplicatesJoined).toBe(0);
  });
  it("rejects unknown providers in row errors", () => {
    const csv =
      "provider,reference,date\nthriva,R1,01/02/2026\nconstructor,R2,01/02/2026\nmedichecks,R3,01/02/2026";
    const r = parseConversionsCsv(csv, null);
    expect(r.rows.map((x) => x.network_reference)).toEqual(["R3"]);
    expect(r.errors).toEqual([
      'Row 2: unknown provider "thriva".',
      'Row 3: unknown provider "constructor".',
    ]);
  });
});

describe("what a network export can hold", () => {
  const read = (csv: string) => parseConversionsCsv(csv, "medichecks");

  it("reads an amount whose column names pounds, and lists the columns it does not read", () => {
    for (const unit of [" (£)", " (GBP)", " GBP", "_gbp", " £"]) {
      const { rows, unreadColumns } = read(
        `Reference,Date,Commission${unit}\nR1,01/02/2026,5`,
      );
      expect([rows[0]?.commission_gbp, unreadColumns], unit).toEqual([5, []]);
    }
    const euros = read(
      "Reference,Date,Campaign,Commission (€),\nR1,01/02/2026,x,5,",
    );
    expect(euros.rows[0]?.commission_gbp).toBeNull();
    expect(euros.unreadColumns).toEqual(["Campaign", "Commission (€)"]);
  });
  it("checks every currency column, not only the first", () => {
    const { rows, errors } = read(
      "Reference,Date,Sale Amount,Original Sale Currency,Commission,Commission Currency\n" +
        "R1,01/02/2026,40,GBP,5,EUR\nR2,01/02/2026,40,GBP,5,GBP\nR3,01/02/2026,40,USD,5,GBP",
    );
    expect(rows.map((row) => row.network_reference)).toEqual(["R2"]);
    expect(errors).toEqual([
      "Row 2: its amounts are in EUR, not pounds.",
      "Row 4: its amounts are in USD, not pounds.",
    ]);
  });
  it("reads a row with a negative amount as the reversal of its sale", () => {
    const sale = "R1,10/02/2026,confirmed,10,100";
    for (const [name, lines] of Object.entries({
      later: [sale, "R1,12/02/2026,confirmed,-10,"],
      "first in the file, same date": ["R1,10/02/2026,,-2,", sale],
      "before its sale": ["R1,09/02/2026,pending,-10,-100", sale],
      "by its status alone, same date": ["R1,10/02/2026,reversed,,", sale],
    })) {
      const { rows } = read(
        `Reference,Date,Status,Commission,Order Value\n${lines.join("\n")}`,
      );
      expect(rows, name).toHaveLength(1);
      expect(rows[0], name).toMatchObject({
        status: "reversed",
        commission_gbp: 10,
        order_value_gbp: 100,
        sale_in_file: true,
      });
    }
    // Under another reference it cannot be joined, and is never a sale.
    const apart = read(
      "Reference,Date,Status,Commission\nR1,10/02/2026,confirmed,10\nR1-R,12/02/2026,confirmed,-10\nR1-R,12/02/2026,,-10",
    ).rows;
    expect(
      apart.map((row) => [row.network_reference, row.status, row.sale_in_file]),
    ).toEqual([
      ["R1", "confirmed", undefined],
      ["R1-R", "reversed", undefined],
    ]);
  });
  it("dates a sale by its own date, not its click's, whichever comes first", () => {
    const { rows } = read(
      "Click Date,Reference,Transaction Date\n30/01/2026,R1,01/02/2026",
    );
    expect(rows[0]?.converted_at).toBe("2026-02-01T00:00:00.000Z");
  });
  it('reads a cell written as ="..." without its wrapping', () => {
    const { rows } = read(
      'Reference,Date,Commission\n="00123",01/02/2026,="1,234.50"',
    );
    expect(rows[0]).toMatchObject({
      network_reference: "00123",
      commission_gbp: 1234.5,
    });
  });
  it("refuses references a spreadsheet has cut short, which would join other sales", () => {
    const { rows, errors } = read(
      "Reference,Date\n1.23457E+15,01/02/2026\n1.23457E+15,02/02/2026",
    );
    expect(rows).toEqual([]);
    expect(errors[0]).toMatch(/^Row 2: a spreadsheet shortened the reference/);
  });
  it("reads each amount form, and refuses one with two readings", () => {
    const READ: [string, number | null][] = [
      ["1,234.56", 1234.56],
      ["1 234.56", 1234.56],
      ["1\u00a0234.56", 1234.56],
      ["£1,234.56", 1234.56],
      ["£ 7.00", 7],
      ["7.00 GBP", 7],
      ["-4.20", -4.2],
      ["-£4.20", -4.2],
      ["£-4.20", -4.2],
      ["0.125", 0.13],
      // £1.23 or £1,234.
      ["1.234", null],
      ["12.345", null],
      ["1.234,56", null],
      ["1 234,56", null],
      ["1,234,56", null],
      ["12 50", null],
      ["£5 £6", null],
      ["--5", null],
      ["(4.20)", null],
      ["£4.20 EUR", null],
      ["=A1*2", null],
    ];
    expect(READ.map(([text]) => [text, parseMoney(text)])).toEqual(READ);
  });
});

describe("London day bounds", () => {
  it("uses GMT in winter", () => {
    expect(londonDayStart("2026-01-15").toISOString()).toBe(
      "2026-01-15T00:00:00.000Z",
    );
    expect(nextLondonDayStart("2026-01-31").toISOString()).toBe(
      "2026-02-01T00:00:00.000Z",
    );
  });
  it("uses BST in summer, so the last day is fully counted", () => {
    expect(nextLondonDayStart("2026-07-10").toISOString()).toBe(
      "2026-07-10T23:00:00.000Z",
    );
    expect(londonDayStart("2026-07-10").toISOString()).toBe(
      "2026-07-09T23:00:00.000Z",
    );
  });
  it("handles the clock-change days", () => {
    expect(nextLondonDayStart("2026-03-28").toISOString()).toBe(
      "2026-03-29T00:00:00.000Z",
    );
    expect(nextLondonDayStart("2026-03-29").toISOString()).toBe(
      "2026-03-29T23:00:00.000Z",
    );
    expect(nextLondonDayStart("2026-10-24").toISOString()).toBe(
      "2026-10-24T23:00:00.000Z",
    );
    expect(nextLondonDayStart("2026-10-25").toISOString()).toBe(
      "2026-10-26T00:00:00.000Z",
    );
  });
});
