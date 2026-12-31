import { describe, expect, it } from "vitest";
import {
  applyProviderRows,
  type ProviderDatasetRow,
} from "../../../supabase/functions/_shared/scrape/applyProviderRows";

type Row = Record<string, unknown>;

/** One listed test, with the two reads and one write the function makes. */
function database(found: Row[]) {
  const writes: Row[] = [];
  const read = {
    eq: () => read,
    in: () => read,
    ilike: () => read,
    limit: () => Promise.resolve({ data: found, error: null }),
  };
  const db = {
    from: () => ({
      select: () => read,
      update: (patch: Row) => {
        writes.push(patch);
        const done = {
          eq: () => done,
          then: (resolve: (value: unknown) => unknown) =>
            resolve({ error: null }),
        };
        return done;
      },
    }),
  };
  return { db, writes };
}

const LISTED = { id: "row-1" };
const apply = async (item: ProviderDatasetRow, found: Row[] = [LISTED]) => {
  const { db, writes } = database(found);
  const result = await applyProviderRows(db, "clinilabs", [
    { url: "https://example.test/a", ...item },
  ]);
  return { result, write: writes[0], writes };
};

describe("applyProviderRows", () => {
  it("never copies a clinician review from an outside dataset", async () => {
    // Only the syncs' own reader may say a page states one.
    for (const claimed of [true, false]) {
      const { write } = await apply({ price: 49, gp_review_included: claimed });
      expect(write).toMatchObject({ price: 49 });
      expect(write).not.toHaveProperty("gp_review_included");
    }
  });

  it.each([
    [49, 49],
    ["49.5", 49.5],
    [" 1099.00 ", 1099],
  ])(
    "stores the price %j everywhere the site reads one",
    async (raw, price) => {
      const { write, result } = await apply({ price: raw });
      expect(write).toMatchObject({
        price,
        base_price: price,
        price_not_stated: false,
      });
      // The database owns the total. A sync that sent one would overrule it.
      expect(write).not.toHaveProperty("total_expected_cost");
      expect(write?.["scraped_at"]).toBe(write?.["last_validated_at"]);
      expect(typeof write?.["last_validated_at"]).toBe("string");
      expect(result.updated).toBe(1);
    },
  );

  it.each([
    "From £49 to £99",
    "£49",
    "1,099",
    "49.999",
    "-49",
    "4e3",
    0,
    "0.00",
    1,
    -5,
    NaN,
    Infinity,
    "",
    null,
    undefined,
  ])("neither stores nor stamps a price it cannot read: %j", async (raw) => {
    const { write } = await apply({
      price: raw,
      turnaround_raw: "2 to 5 working days",
    });
    expect(write).toEqual({
      turnaround_raw: "2 to 5 working days",
      turnaround_days: 5,
      turnaround_hours: 120,
      turnaround_unit: "days",
    });
  });

  it("writes nothing for a row that states nothing", async () => {
    const { writes, result } = await apply({});
    expect(writes).toEqual([]);
    expect(result).toMatchObject({ matched: 1, updated: 0 });
    expect(result.unmatched[0]?.reason).toBe("no_fields");
  });

  it("reads a fee by the same rule", async () => {
    const { write } = await apply({
      price: 49,
      clinic_fee: "from £25 to £45",
      home_nurse_fee: "45",
    });
    expect(write).not.toHaveProperty("clinic_phlebotomy_cost");
    expect(write?.["home_phlebotomy_cost"]).toBe(45);
  });

  it("never writes when more than one test, or none, matches", async () => {
    expect((await apply({ price: 49 }, [LISTED, LISTED])).writes).toEqual([]);
    expect((await apply({ price: 49 }, [])).writes).toEqual([]);
  });
});
