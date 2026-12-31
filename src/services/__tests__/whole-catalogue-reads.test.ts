import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));

import { testsApi } from "@/api/supabase/tests.api";
import { CANCER_SEARCH_TERMS } from "@/data/compare/cancerBiomarkers";
import { fetchLibraryCategories } from "@/services/BiomarkerLibraryService";
import { CANCER_FILTER, getCancerTests } from "@/services/cancer-tests";
import { CompareService } from "@/services/CompareService";
import { getSimilarCatalogueTests } from "@/services/educational-test-catalogue";

const argsOf = (calls: StubCall[], method: string) =>
  calls.filter(([name]) => name === method).map(([, args]) => args);

/** Answers like the REST service: the rows asked for, never above 1,000. */
const serve =
  (rows: Record<string, unknown>[]) =>
  (table: string, calls: StubCall[]): unknown => {
    if (table === "provider_collection_fee_rules")
      return { data: [], error: null };
    const inIds = argsOf(calls, "in").find(([column]) => column === "id");
    if (inIds) {
      const ids = inIds[1] as string[];
      return {
        data: rows.filter((r) => ids.includes(String(r.id))),
        error: null,
      };
    }
    const [range] = argsOf(calls, "range");
    const [from, to] = (range as [number, number] | undefined) ?? [0, 999];
    const [limit] = argsOf(calls, "limit");
    return {
      data: rows
        .slice(from, Math.min(to, from + 999) + 1)
        .slice(0, (limit?.[0] as number) ?? 1000),
      error: null,
    };
  };

describe("reads of the whole catalogue", () => {
  let stub: ReturnType<typeof queryStub>;
  const answerWith = (rows: Record<string, unknown>[]) => {
    stub = queryStub(serve(rows));
    db.from = stub.from;
  };
  beforeEach(() => answerWith([]));

  it("the library filter holds a category that only appears after row 1,000", async () => {
    answerWith([
      ...Array.from({ length: 1000 }, () => ({ category: "Hormones" })),
      ...Array.from({ length: 582 }, () => ({ category: "Autoimmune" })),
      { category: "Inflammation" },
    ]);
    expect(await fetchLibraryCategories()).toEqual([
      "Autoimmune",
      "Hormones",
      "Inflammation",
    ]);
  });

  it("cancer tests are chosen by the database, by columns the page shows", async () => {
    answerWith(
      Array.from({ length: 1001 }, (_, i) => ({
        id: `t${i}`,
        test_name: "PSA",
        provider_id: "medichecks",
        price: 40,
      })),
    );
    expect(await getCancerTests()).toHaveLength(1001);
    const calls = stub.callsOn("unified_provider_tests");
    expect(argsOf(calls, "or")).toEqual([[CANCER_FILTER], [CANCER_FILTER]]);
    expect(argsOf(calls, "select").flat()).not.toContain("*");
  });

  it("the cancer filter asks for each term in each of the three columns", () => {
    // SELECT, 31/12/2026: the filter lists the same 375 tests as the words
    // matched in the browser did.
    const conditions = CANCER_FILTER.split(",");
    expect(conditions).toHaveLength(CANCER_SEARCH_TERMS.length * 3);
    expect(conditions).toContain("description.ilike.%ca 125%");
    expect(CANCER_FILTER).not.toMatch(/[()"]/);
  });

  it("similar tests read a few rows of a few columns, from other providers", async () => {
    answerWith(
      Array.from({ length: 200 }, (_, i) => ({
        id: `t${i}`,
        test_name: i < 2 ? "Thyroid Check" : `Thyroid ${i}`,
        provider_id: "randox",
        price: 40 + i,
      })),
    );
    const similar = await getSimilarCatalogueTests(
      "thyroid",
      "thyroid check",
      "medichecks",
    );
    expect(similar.map((row) => row.id)).toEqual(["t2", "t3", "t4"]);
    const [first] = stub.queries;
    expect(argsOf(first!.calls, "limit")).toEqual([[24]]);
    expect(argsOf(first!.calls, "neq")).toEqual([
      ["provider_id", "medichecks"],
    ]);
    expect(argsOf(first!.calls, "select")).not.toEqual([["*"]]);
  });

  it("the compare page lists every test, the dearest too", async () => {
    // It read the 600 cheapest of 765 until 31/12/2026, so nothing from £154
    // up was on it and "price: high to low" opened with the wrong test.
    answerWith(
      Array.from({ length: 1001 }, (_, i) => ({
        id: `t${String(i).padStart(4, "0")}`,
        test_name: `Test ${i}`,
        provider_id: "medichecks",
        price: 10 + i,
      })),
    );
    const all = await CompareService.getTestsByCategory("all");
    expect(all).toHaveLength(1001);
    expect(all.at(-1)?.price).toBe(1010);
    expect(await CompareService.searchTests("test")).toHaveLength(1001);
    // The search page has a read of its own.
    const found = await testsApi.searchTests("test");
    expect(found.data).toHaveLength(1001);
    expect(found.data?.at(-1)?.price).toBe(1010);
    for (const calls of stub.queries
      .filter(({ calls }) => argsOf(calls, "range").length > 0)
      .map((query) => query.calls))
      // Two tests at one price keep their places from page to page.
      expect(argsOf(calls, "order").at(-1)).toEqual([
        "id",
        { ascending: true },
      ]);
  });
});
