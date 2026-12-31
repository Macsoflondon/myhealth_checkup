import { beforeEach, describe, expect, it, vi } from "vitest";

const { listing, fetchViewPricing } = vi.hoisted(() => ({
  listing: {
    asked: [] as string[],
    answer: { data: [] as unknown[], error: null as unknown },
  },
  fetchViewPricing: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        in: async (_column: string, ids: string[]) => {
          listing.asked = ids;
          return listing.answer;
        },
      }),
    }),
  },
}));
vi.mock("@/lib/viewPricing", () => ({ fetchViewPricing }));

import { fetchSavedTestsNow, savedTestsKey } from "@/lib/saved-tests";
import { isWebAddress } from "@/lib/web-address";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("what the listing says now for saved tests", () => {
  beforeEach(() => {
    listing.asked = [];
    listing.answer = { data: [], error: null };
    fetchViewPricing.mockReset().mockResolvedValue(new Map());
  });

  it("gives each listed test its provider id and the price read now", async () => {
    listing.answer = {
      data: [{ id: A, provider_id: "medichecks", is_addon: false }],
      error: null,
    };
    fetchViewPricing.mockResolvedValue(
      new Map([
        [
          A,
          {
            id: A,
            price: 49,
            collection_routes: [
              {
                route: "home_kit",
                label: "Home kit",
                fee_type: "none",
                fee: 0,
                total: 49,
              },
            ],
          },
        ],
      ]),
    );
    const now = await fetchSavedTestsNow([A, B]);

    expect(now.get(A)?.providerId).toBe("medichecks");
    expect(now.get(A)?.headline.amount).toBe(49);
    // B is saved but the catalogue no longer lists it.
    expect(now.has(B)).toBe(false);
  });

  it("says the price is not stated when the listing gives none", async () => {
    listing.answer = {
      data: [{ id: A, provider_id: "medichecks", is_addon: null }],
      error: null,
    };
    const now = await fetchSavedTestsNow([A]);
    expect(now.get(A)?.headline.text).toBe("Price not stated");
  });

  it("leaves out an id the database would refuse, and asks once for the rest", async () => {
    await fetchSavedTestsNow([A, "not-a-uuid", A]);
    expect(listing.asked).toEqual([A]);
    expect(fetchViewPricing).toHaveBeenCalledWith([A]);
  });

  it("asks nothing when no saved id can be listed", async () => {
    expect((await fetchSavedTestsNow(["legacy-id"])).size).toBe(0);
    expect(fetchViewPricing).not.toHaveBeenCalled();
  });

  it("throws when the listing cannot be read", async () => {
    listing.answer = { data: [], error: new Error("down") };
    await expect(fetchSavedTestsNow([A])).rejects.toThrow("down");
  });

  it("keys a set of ids the same in any order", () => {
    expect(savedTestsKey([B, A, B])).toBe(savedTestsKey([A, B]));
  });
});

describe("a stored address that may go in a link", () => {
  it.each([
    ["https://example.org/r/1", true],
    ["http://example.org/r/1", true],
    ["javascript:alert(1)", false],
    ["data:text/html,<p>x</p>", false],
    ["/results/1", false],
    ["", false],
    [null, false],
    [undefined, false],
  ])("%s -> %s", (url, expected) => {
    expect(isWebAddress(url)).toBe(expected);
  });
});
