import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { queryStub } from "@/test/query-stub";

const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));

import { atHomeCards } from "@/lib/at-home-cards";
import { firstScreenDetailIds } from "@/lib/first-screen-details";
import {
  atHomeTestsQueryOptions,
  type AtHomeTest,
} from "@/hooks/queries/useAtHomeTests";
import { prefetchPublicListing } from "@/services/public-listing-prefetch";
import { testDetailsQueryOptions } from "@/hooks/queries/useTestDetailsByIds";

const uuid = (i: number) =>
  `ef460159-82b6-4407-bca1-${String(i).padStart(12, "0")}`;
/** What the view and the fee rules say of a home kit. */
const row = (i: number) => ({
  id: uuid(i),
  provider_id: "medichecks",
  test_name: `Test ${i}`,
  category: "Thyroid",
  canonical_category: i % 2 ? "thyroid" : "heart",
  price: 40,
  sample_type: "finger_prick",
  sample_type_raw: "finger_prick",
  turnaround_days_text: null,
  biomarker_count: 3,
  url: "https://www.medichecks.com/products/x",
  image_url: null,
  home_kit_available: true,
  clinic_visit_available: false,
  is_popular: false,
  is_addon: false,
  url_verified: null,
  in_stock: null,
  description: "Words of the provider.",
  biomarkers_list: ["TSH"],
});

const answer = (count: number) => {
  const rows = Array.from({ length: count }, (_, i) => row(i));
  const stub = queryStub((table, calls) => {
    if (table === "provider_collection_fee_rules")
      return { data: [], error: null };
    const [range] = calls.filter(([method]) => method === "range");
    const [from, to] = (range?.[1] as [number, number]) ?? [0, 999];
    const ids = calls.find(
      ([method, args]) => method === "in" && args[0] === "id",
    );
    const found = ids
      ? rows.filter((r) => (ids[1][1] as string[]).includes(r.id))
      : rows;
    return { data: found.slice(from, to + 1), error: null };
  });
  db.from = stub.from;
  return stub;
};

describe("/at-home-tests", () => {
  it("lists every kit without the text of any", async () => {
    const stub = answer(184);
    const client = new QueryClient();
    const kits = await client.fetchQuery(atHomeTestsQueryOptions(client));
    expect(kits).toHaveLength(184);
    expect(kits[0]).toHaveProperty("collection_routes");
    expect(Object.keys(kits[0]!).join()).not.toMatch(
      /collection_fee|total_expected|checked_at/,
    );
    const [first] = stub.queries;
    const columns = String(
      first!.calls.find(([method]) => method === "select")![1][0],
    );
    expect(columns).not.toMatch(
      /description|biomarkers_list|symptoms|conditions|who_should_test/,
    );
  });

  it.each([null, "thyroid"])(
    "opens with the details the route read, for section %s",
    async (section) => {
      answer(60);
      const client = new QueryClient();
      await prefetchPublicListing(client, "/at-home-tests", section);
      const kits = client.getQueryData<AtHomeTest[]>(["at-home-tests"])!;
      const cards = atHomeCards(kits, section);
      expect(cards).toHaveLength(section ? 30 : 60);
      const ids = firstScreenDetailIds(cards);
      expect(ids).toHaveLength(12);
      const details = client.getQueryData<Record<string, object>>(
        testDetailsQueryOptions(ids).queryKey,
      );
      expect(Object.keys(details ?? {})).toHaveLength(12);
    },
  );

  it("a kit whose details are not read yet does not claim to have none", () => {
    const [card] = atHomeCards(
      [{ ...row(1), collection_routes: [] } as unknown as AtHomeTest],
      null,
    );
    expect(card).toMatchObject({
      desc: undefined,
      detailsDeferred: true,
      biomarkerCount: 3,
      inStock: null,
    });
  });
});
