import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const row = {
  id: "ef460159-82b6-4407-bca1-467ebad44d1f",
  provider_id: "medichecks",
  test_name: "Iron Check",
  price: 39,
  url: "https://www.medichecks.com/iron",
  biomarker_count: null,
};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub((table) => ({
      data: table === "provider_collection_fee_rules" ? [] : [row],
      error: null,
    })).from,
  },
}));
// The names we hold, counted: what the evidence once gave as the number.
vi.mock("@/services/category-evidence.functions", () => ({
  getCategoryEvidence: async () => ({
    [row.id]: { matches: true, isAddon: false, biomarkerCount: 3 },
  }),
}));

import { categoryTestsQueryOptions } from "@/services/category-catalogue";

it("a category card gives no number the provider does not state", async () => {
  const [card] = await new QueryClient().fetchQuery(
    categoryTestsQueryOptions(new QueryClient(), "vitamins"),
  );
  expect(card?.title).toBe("Iron Check");
  expect(card?.biomarkerCount).toBeNull();
});
