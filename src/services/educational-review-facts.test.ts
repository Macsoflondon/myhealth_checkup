import { beforeEach, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

const idOf = (i: number) =>
  `ef460159-82b6-4407-bca1-${String(i).padStart(12, "0")}`;
const state = vi.hoisted(() => ({ fails: false, size: 3 }));
const listed = () =>
  Array.from({ length: state.size }, (_, i) => ({
    id: idOf(i),
    test_name: "Cholesterol test",
    is_addon: false,
    clinical_review_fee: 0,
  }));
const stub = queryStub((table, calls: StubCall[]) => {
  if (table === "unified_provider_tests")
    return { data: listed(), error: null };
  if (state.fails) return { data: null, error: { message: "down" } };
  const ids = calls.find(([method]) => method === "in")?.[1][1] as string[];
  // t-0 states a review, t-1 states there is none, t-2 has no row.
  return {
    data: ids
      .filter((id) => id !== idOf(2))
      .map((id) => ({
        id,
        gp_review_included: id !== idOf(1),
        clinical_review_type: "included",
      })),
    error: null,
  };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => stub.from(table) },
}));
vi.mock("@/lib/viewPricing", () => ({
  priceRows: async (rows: unknown[]) => rows,
}));
vi.mock("@/services/sold-out-tests", () => ({
  withoutSoldOut: async (rows: unknown[]) => rows,
}));

import { clinicalReviewFact } from "@/lib/clinical-review";
import {
  educationalPanelQuery,
  type PricedCatalogueRow,
} from "./educational-test-catalogue";

const read = () =>
  (
    educationalPanelQuery("lipid-profile").queryFn as unknown as () => Promise<
      PricedCatalogueRow[]
    >
  )();

beforeEach(() => {
  state.fails = false;
  state.size = 3;
  stub.queries.length = 0;
});

it("a guide reads what each provider's page states about a review", async () => {
  expect((await read()).map(clinicalReviewFact)).toEqual([
    { included: true },
    null,
    null,
  ]);
});

it("a review that could not be read is not mentioned, and the prices stay", async () => {
  state.fails = true;
  const rows = await read();
  expect(rows).toHaveLength(3);
  expect(rows.map(clinicalReviewFact)).toEqual([null, null, null]);
});

it("asks for the reviews of 450 tests in three requests, and for none in none", async () => {
  state.size = 450;
  await read();
  const asked = () => stub.queries.filter((q) => q.table === "provider_tests");
  expect(asked()).toHaveLength(3);
  stub.queries.length = 0;
  state.size = 0;
  expect(await read()).toEqual([]);
  expect(asked()).toHaveLength(0);
});

it("reads a page's own tests only, not those of the other guide pages", async () => {
  const rows = await (
    educationalPanelQuery("iron-profile").queryFn as unknown as () => Promise<
      PricedCatalogueRow[]
    >
  )();
  // Every row of the stub is a cholesterol test.
  expect(rows).toEqual([]);
});
