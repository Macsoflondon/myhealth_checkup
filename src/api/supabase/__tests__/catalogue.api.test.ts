import { describe, expect, it, vi } from "vitest";

interface Call {
  table: string;
  filters: Record<string, unknown>;
}

const { calls, rows } = vi.hoisted(() => ({
  calls: [] as Call[],
  rows: {
    tests_master: [
      {
        id: "m1",
        test_name: "Thyroid Check",
        category: "thyroid",
        sample_type: "Blood",
        biomarkers: [],
      },
    ],
    provider_tests: [
      {
        id: "t1",
        test_name: "Thyroid Check",
        provider_id: "medichecks",
        price: 45,
        category: "Thyroid",
      },
    ],
    provider_test_mapping: [
      {
        test_master_id: "m1",
        provider_id: "medichecks",
        provider_test_uuid: "t1",
        provider_test_name: "Thyroid Check",
        availability_status: "available",
      },
      {
        test_master_id: "m-old",
        provider_id: "medichecks",
        provider_test_uuid: "t1",
        provider_test_name: "Thyroid Check",
        availability_status: "discontinued",
      },
    ],
  } as Record<string, Record<string, unknown>[]>,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from(table: string) {
      const call: Call = { table, filters: {} };
      calls.push(call);
      const chain = {
        select: () => chain,
        order: () => chain,
        eq(column: string, value: unknown) {
          call.filters[column] = value;
          return chain;
        },
        // Answers as the database would: only rows that pass every filter.
        range: () =>
          Promise.resolve({
            data: rows[table].filter((row) =>
              Object.entries(call.filters).every(
                ([column, value]) => !(column in row) || row[column] === value,
              ),
            ),
            error: null,
          }),
      };
      return chain;
    },
  },
}));

import { fetchCatalogue } from "../catalogue.api";

describe("fetchCatalogue", () => {
  it("reads only links in use, so a test shows under one master test", async () => {
    const catalogue = await fetchCatalogue();

    const links = calls.find((call) => call.table === "provider_test_mapping");
    expect(links?.filters).toEqual({ availability_status: "available" });
    expect(catalogue.links.map((link) => link.test_master_id)).toEqual(["m1"]);
  });

  it("reads active master tests and tests on sale", async () => {
    calls.length = 0;
    await fetchCatalogue();

    const filters = (table: string) =>
      calls.find((call) => call.table === table)?.filters;
    expect(filters("tests_master")).toEqual({ is_active: true });
    expect(filters("provider_tests")).toEqual({ is_active: true });
  });
});
