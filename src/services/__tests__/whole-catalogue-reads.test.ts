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
import { withTestsNamingBiomarker } from "@/services/tests-naming-biomarker";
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
      .filter(
        ({ table, calls }) =>
          table === "provider_tests" && argsOf(calls, "range").length > 0,
      )
      .map((query) => query.calls))
      // Two tests at one price keep their places from page to page.
      expect(argsOf(calls, "order").at(-1)).toEqual([
        "id",
        { ascending: true },
      ]);
  });

  it("a search finds the tests that measure the biomarker, not only those that say so", async () => {
    // Of 101 tests that list ferritin, 65 name it in no text of their own, so
    // a library link "38 tests" opened on two (SELECT, 01/01/2027).
    const said = { id: "b", test_name: "Ferritin", price: 30 };
    const measures = { id: "a", test_name: "Well Woman", price: 20 };
    const named = { id: "c", test_name: "Iron Check", price: 40 };
    for (const search of [
      async (words: string) => (await testsApi.searchTests(words)).data,
      (words: string) => CompareService.searchTests(words, ["medichecks"]),
    ]) {
      stub = queryStub((table, calls) => {
        if (table === "provider_test_biomarkers")
          return { data: [{ provider_test_id: "a" }], error: null };
        if (table === "biomarker_provider_comparison")
          return {
            data: [{ provider_test_id: "b" }, { provider_test_id: "c" }],
            error: null,
          };
        if (argsOf(calls, "range").length > 0 && table === "provider_tests")
          return { data: [said], error: null };
        return serve([measures, named, said])(table, calls);
      });
      db.from = stub.from;
      const found = await search("Ferritin (iron stores)");
      expect(found?.map((row) => row.id)).toEqual(["a", "b", "c"]);
      expect(
        argsOf(stub.callsOn("biomarker_provider_comparison"), "filter"),
      ).toEqual([
        ["biomarker_name", "imatch", String.raw`\mFerritin \(iron stores\)`],
      ]);
    }
    // The biomarker's tests keep to the chosen provider.
    const byId = stub.queries.find(
      ({ table, calls }) =>
        table === "provider_tests" && argsOf(calls, "range").length === 0,
    );
    expect(argsOf(byId!.calls, "in")).toContainEqual([
      "provider_id",
      ["medichecks"],
    ]);
  });

  it("a search for signs alone asks for no biomarker, so it never lists everything", async () => {
    expect(
      await withTestsNamingBiomarker(" () ", Promise.resolve([]), () => {
        throw new Error("no test may be read");
      }),
    ).toEqual([]);
    expect(stub.queries).toHaveLength(0);
  });
});
