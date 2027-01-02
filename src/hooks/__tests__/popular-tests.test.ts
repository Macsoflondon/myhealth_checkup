import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: db.from },
}));
vi.mock("@/lib/viewPricing", () => ({
  loadViewPricing: async () => new Map(),
  mergeActiveRows: (rows: unknown[]) => rows,
}));

import { popularTestsQueryOptions } from "../usePopularTestsFromDatabase";

const read = () => popularTestsQueryOptions(new QueryClient(), 24).queryFn();

describe("the popular tests", () => {
  beforeEach(() => db.from.mockReset());

  it("fail when the read fails, and never show the dearest tests in their place", async () => {
    let reads = 0;
    const q = queryStub(() =>
      ++reads === 1
        ? { data: null, error: { message: "timeout" } }
        : { data: [{ id: "dear", provider_id: "randox", price: 416 }] },
    );
    db.from.mockImplementation(q.from);
    await expect(read()).rejects.toMatchObject({ message: "timeout" });
    expect(reads).toBe(1);
  });

  it("come in one order, though two share a rank and most have none", async () => {
    const q = queryStub(() => ({
      data: [
        { id: "a", provider_id: "randox", test_name: "Everyman", price: 1 },
      ],
      error: null,
    }));
    db.from.mockImplementation(q.from);
    expect((await read()).map((t) => [t.id, t.provider_name])).toEqual([
      ["a", "Randox Health"],
    ]);
    const orders = q
      .callsOn("provider_tests")
      .filter(([method]) => method === "order")
      .map(([, args]) => args[0]);
    expect(orders).toEqual(["is_popular", "popularity_rank", "id"]);
  });
});
