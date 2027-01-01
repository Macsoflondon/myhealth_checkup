import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

interface Row {
  id: string;
  test_name: string;
  provider_test_id: string | null;
}
let rows: Row[] = [];
let fails = false;
const argsOf = (calls: StubCall[], method: string) =>
  calls.filter(([name]) => name === method).map(([, args]) => args);

const stub = queryStub((_table, calls) => {
  if (fails) return { data: null, error: { message: "timeout" } };
  let found: Row[] = rows;
  for (const [column, value] of argsOf(calls, "eq"))
    if (column === "id") found = found.filter((row) => row.id === value);
  for (const [, values] of argsOf(calls, "in"))
    found = found.filter((row) =>
      (values as unknown[]).includes(row.provider_test_id),
    );
  return argsOf(calls, "maybeSingle").length
    ? { data: found[0] ?? null, error: null }
    : { data: found, error: null };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => stub.from(table) },
}));
vi.mock("@/lib/viewPricing", () => ({
  fetchViewPricing: async () => new Map(),
  mergeViewPricing: (row: object) => row,
}));

import { findTestByIdOrSlug } from "@/utils/testSlugLookup";

const ID = "ef460159-82b6-4407-bca1-467ebad44d1f";
const find = (address: string) => findTestByIdOrSlug("clinilabs", address);

beforeEach(() => {
  stub.queries.length = 0;
  fails = false;
  rows = [
    { id: ID, test_name: "Ferritin Blood Test", provider_test_id: null },
    { id: "b", test_name: "Other", provider_test_id: "iron-test" },
    { id: "c", test_name: "Exact", provider_test_id: "iron" },
  ];
});

describe("how many reads a test address costs", () => {
  it("finds a listed id in one read", async () => {
    expect((await find(ID))?.id).toBe(ID);
    expect(stub.queries).toHaveLength(1);
  });

  it("asks for every form of the provider's reference at once, each form once", async () => {
    expect((await find("iron"))?.id).toBe("c");
    expect(stub.queries).toHaveLength(1);
    const [[, values]] = argsOf(stub.queries[0]!.calls, "in");
    expect(values).toEqual(["iron", "iron-blood-test", "iron-test"]);
  });

  it("takes the address as written before a variation of it", async () => {
    rows.reverse();
    expect((await find("iron-test"))?.id).toBe("b");
  });

  it("reads names and references only to match a name, then the one row", async () => {
    expect((await find("ferritin"))?.id).toBe(ID);
    expect(stub.queries).toHaveLength(3);
    expect(argsOf(stub.queries[1]!.calls, "select")).toEqual([
      ["id, test_name, provider_test_id, earlier_slugs"],
    ]);
  });

  it("answers null for an address nobody lists, in at most two reads", async () => {
    expect(await find("no-such-test")).toBeNull();
    expect(stub.queries).toHaveLength(2);
    stub.queries.length = 0;
    expect(await find("ffffffff-82b6-4407-bca1-467ebad44d1f")).toBeNull();
    expect(stub.queries).toHaveLength(2);
    expect(await find("-")).toBeNull();
  });

  it.each(['a",b', '"iron"', "iron\\", "iron\u0000"])(
    "never sends the database an address it cannot read: %j",
    async (address) => {
      expect(await find(address)).toBeNull();
      const sent = stub.queries.flatMap(({ calls }) => argsOf(calls, "in"));
      expect(JSON.stringify(sent)).not.toMatch(/\\"|\\\\|u0000/);
    },
  );

  it("throws when a read fails: that is not a missing test", async () => {
    fails = true;
    await expect(find(ID)).rejects.toThrow("timeout");
    await expect(find("iron")).rejects.toThrow("timeout");
  });
});
