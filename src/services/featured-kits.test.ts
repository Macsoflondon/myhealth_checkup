import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  filters: [] as string[],
  error: null as { message: string } | null,
}));

vi.mock("@/integrations/supabase/client", () => {
  const query = {
    select: () => query,
    eq: () => query,
    or: (filter: string) => {
      mocks.filters.push(filter);
      return Promise.resolve({ data: mocks.rows, error: mocks.error });
    },
  };
  return { supabase: { from: () => query } };
});

// The price of each row is the view's. Here: the row with one home kit route.
vi.mock("@/lib/viewPricing", () => ({
  priceRows: (rows: Array<Record<string, unknown>>) =>
    Promise.resolve(
      rows.map((row) => ({
        ...row,
        price: row.test_price,
        collection_fee_type: "none",
        collection_fee_amount: null,
        collection_fee_note: null,
        total_expected_cost: row.test_price,
        price_checked_at: null,
        collection_routes: [],
      })),
    ),
}));

vi.mock("./public-catalogue-memo", () => ({
  publicCatalogueRead: (_key: string, load: () => Promise<unknown>) => load(),
}));

import { getFeaturedKits, pageSlug } from "./featured-kits";

const row = (over: Record<string, unknown>) => ({
  id: "id-1",
  url: "https://www.goodbodyclinic.com/product/sports-and-fitness-blood-test",
  is_addon: false,
  category: "Sports & Fitness",
  description:
    "A hormone blood test for people who train. It measures eleven markers. A third sentence that the excerpt leaves out because the first two are enough.",
  turnaround_days_text: "Results in 3–5 working days",
  biomarker_count: 11,
  biomarkers_list: Array.from({ length: 11 }, (_, i) => `Marker ${i + 1}`),
  measurement_type: "biomarkers",
  test_price: 99,
  ...over,
});

beforeEach(() => {
  mocks.rows = [];
  mocks.filters = [];
  mocks.error = null;
});

describe("getFeaturedKits", () => {
  it("gives each kit the listed test's own result time, count and words", async () => {
    mocks.rows = [row({})];
    const facts = await getFeaturedKits(["sports-and-fitness-blood-test"]);
    const kit = facts["sports-and-fitness-blood-test"];
    expect(kit.turnaround).toBe("Results in 3–5 working days");
    expect(kit.measures).toBe("11 biomarkers");
    expect(kit.about).toBe(
      "A hormone blood test for people who train. It measures eleven markers.",
    );
    expect(kit.text).toContain("99");
  });

  it("says nothing where the provider states nothing", async () => {
    mocks.rows = [
      row({
        turnaround_days_text: "results",
        biomarker_count: null,
        biomarkers_list: null,
        description: null,
      }),
    ];
    const kit = (await getFeaturedKits(["sports-and-fitness-blood-test"]))[
      "sports-and-fitness-blood-test"
    ];
    expect(kit.turnaround).toBeNull();
    expect(kit.measures).toBeNull();
    expect(kit.about).toBe("");
  });

  it("matches the page address exactly, with or without a slash or query", async () => {
    mocks.rows = [
      row({ id: "a", url: "https://x.test/p/prostate-psa-blood-test/?ref=1" }),
      row({ id: "b", url: "https://x.test/p/prostate-psa-blood-test-plus" }),
    ];
    const facts = await getFeaturedKits(["prostate-psa-blood-test"]);
    expect(Object.keys(facts)).toEqual(["prostate-psa-blood-test"]);
  });

  it("asks only for the kits on the wheel", async () => {
    mocks.rows = [];
    await getFeaturedKits(["b-test", "a-test", "a-test", "Bad Slug,or.x"]);
    expect(mocks.filters).toEqual(["url.like.*/a-test*,url.like.*/b-test*"]);
  });

  it("asks nothing when no kit has a page address", async () => {
    expect(await getFeaturedKits([])).toEqual({});
    expect(mocks.filters).toEqual([]);
  });

  it("fails loudly when the read fails", async () => {
    mocks.error = { message: "down" };
    await expect(getFeaturedKits(["a-test"])).rejects.toEqual({
      message: "down",
    });
  });
});

describe("pageSlug", () => {
  it("takes the last part of the address", () => {
    expect(pageSlug("https://x.test/a/b/")).toBe("b");
    expect(pageSlug("https://x.test/a/b?c=d#e")).toBe("b");
    expect(pageSlug(null)).toBeNull();
    expect(pageSlug("")).toBeNull();
  });
});
