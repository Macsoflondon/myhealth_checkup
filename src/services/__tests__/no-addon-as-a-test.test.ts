import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const row = (id: string, provider: string, price: number, addon: boolean) => ({
  id,
  provider_id: provider,
  test_name: addon ? "Thyroid Stimulating Hormone" : `Thyroid ${id}`,
  price,
  is_addon: addon,
  is_active: true,
});
// Lola Health's add-on is the cheapest thyroid listing of all (31/12/2026).
const rows = [
  row("addon", "lola-health", 12, true),
  row("kit", "london-health-company", 27, false),
  row("whole", "lola-health", 119, false),
];
const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));
vi.mock("@/services/sold-out-tests", () => ({
  soldOutTestIdSet: async () => new Set(),
  withoutSoldOut: async <T>(tests: T[]) => tests,
}));

import { providers } from "@/constants/providers";
import { recommendedTestsQueryOptions } from "@/hooks/queries/useRecommendedTests";
import { popularTestsQueryOptions } from "@/hooks/usePopularTestsFromDatabase";
import { CompareService } from "@/services/CompareService";
import { getSimilarCatalogueTests } from "@/services/educational-test-catalogue";

beforeEach(() => {
  db.from = queryStub((table, calls) => {
    if (table === "provider_collection_fee_rules")
      return { data: [], error: null };
    const asks = (method: string, args: unknown[]) =>
      calls.some(
        ([name, given]) =>
          name === method && JSON.stringify(given) === JSON.stringify(args),
      );
    const ownOnly =
      asks("eq", ["is_addon", false]) || asks("not", ["is_addon", "is", true]);
    return {
      data: asks("eq", ["is_popular", true])
        ? []
        : rows.filter((test) => !ownOnly || !test.is_addon),
      error: null,
    };
  }).from;
});

it("the panel comparison shows a provider's own test, never its add-on", async () => {
  const shown = (await CompareService.getPanelTests("thyroid")).filter(
    (test) => test.available,
  );
  expect(shown.map((test) => test.id)).toEqual(["kit", "whole"]);
});

it("the panel comparison has a column for every provider we list", async () => {
  // It stopped at eight of nine, so EDGE was left out with no word.
  expect(
    (await CompareService.getPanelTests("thyroid"))
      .map((test) => test.provider)
      .sort(),
  ).toEqual(providers.map((provider) => provider.name).sort());
});

it("similar tests can each be bought on their own", async () => {
  expect(
    (await getSimilarCatalogueTests("thyroid")).map((test) => test.id),
  ).toEqual(["kit", "whole"]);
});

it("recommended tests can each be bought on their own", async () => {
  const { queryFn } = recommendedTestsQueryOptions("thyroid");
  expect((await queryFn()).map((test) => test.id)).toEqual(["kit", "whole"]);
});

it("popular tests can each be bought on their own", async () => {
  const { queryFn } = popularTestsQueryOptions(new QueryClient(), 24);
  expect((await queryFn()).map((test) => test.id)).toEqual(["kit", "whole"]);
});
