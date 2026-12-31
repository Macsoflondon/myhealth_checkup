import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: db.from },
}));

import { fetchProviderAccreditations } from "./provider-accreditation-service";
import { fetchSoldOutTestIds, SOLD_OUT_PAGE_SIZE } from "./sold-out-tests";

const answerWith = (rows: unknown, error: unknown = null) => {
  const stub = queryStub(() => ({ data: rows, error }));
  db.from.mockImplementation(stub.from);
  return stub;
};

describe("fetchProviderAccreditations", () => {
  beforeEach(() => {
    db.from.mockReset();
  });

  it("asks for the shown rows by column name, never the admin note", async () => {
    const stub = answerWith([]);
    await fetchProviderAccreditations();
    const calls = stub.callsOn("provider_accreditations");
    const select = calls.find(([method]) => method === "select");
    const columns = String(select?.[1][0] ?? "");
    expect(columns).toContain("is_shown");
    expect(columns).not.toContain("*");
    expect(columns.split(", ")).not.toContain("note");
    expect(calls).toContainEqual(["eq", ["is_shown", true]]);
  });

  it("keeps only the rows the badge rules allow, whatever the database sends", async () => {
    const base = {
      provider_id: "clinilabs",
      scheme: "ukas",
      status: "verified",
      holder_name: null,
      holder_is_partner: false,
      reference: "Lab No. 27641",
      register_url: null,
      evidence_url: null,
      scope_note: null,
      covers_testing: null,
      checked_on: "2026-08-13",
      is_shown: true,
    };
    answerWith([
      base,
      { ...base, provider_id: "lola-health", status: "claimed" },
      { ...base, provider_id: "london-health-company", status: "none" },
      {
        ...base,
        provider_id: "lola-health",
        scheme: "cqc",
        covers_testing: false,
      },
      { ...base, provider_id: "sports-blood-tests", is_shown: false },
    ]);
    const record = await fetchProviderAccreditations();
    expect(record.map((row) => row.providerId)).toEqual(["clinilabs"]);
    expect(record[0].reference).toBe("Lab No. 27641");
  });

  it("throws when the read fails, so the page shows no badge and no guess", async () => {
    answerWith(null, { message: "relation does not exist" });
    await expect(fetchProviderAccreditations()).rejects.toMatchObject({
      message: "relation does not exist",
    });
  });
});

describe("fetchSoldOutTestIds", () => {
  beforeEach(() => {
    db.from.mockReset();
  });

  it("reads the listing for tests whose stock is false", async () => {
    const stub = answerWith([{ id: "a", in_stock: false }]);
    expect(await fetchSoldOutTestIds()).toEqual(["a"]);
    expect(stub.callsOn("unified_provider_tests")).toContainEqual([
      "eq",
      ["in_stock", false],
    ]);
  });

  it("never treats true or unknown stock as sold out", async () => {
    answerWith([
      { id: "sold", in_stock: false },
      { id: "in", in_stock: true },
      { id: "unknown", in_stock: null },
      { id: "missing" },
    ]);
    expect(await fetchSoldOutTestIds()).toEqual(["sold"]);
  });

  it("throws when the read fails", async () => {
    answerWith(null, { message: "column in_stock does not exist" });
    await expect(fetchSoldOutTestIds()).rejects.toBeTruthy();
  });

  // The API answers with at most 1,000 rows and says nothing about the rest.
  const fullPage = Array.from({ length: SOLD_OUT_PAGE_SIZE }, (_, index) => ({
    id: `test-${index}`,
    in_stock: false,
  }));
  const firstRowAsked = (calls: [string, unknown[]][]) =>
    calls.find(([method]) => method === "range")?.[1][0];

  it("reads past the first thousand rows, a page at a time, in id order", async () => {
    const stub = queryStub((_, calls) => ({
      data:
        firstRowAsked(calls) === 0
          ? fullPage
          : [{ id: "the-last-one", in_stock: false }],
      error: null,
    }));
    db.from.mockImplementation(stub.from);

    const ids = await fetchSoldOutTestIds();
    expect(ids).toHaveLength(SOLD_OUT_PAGE_SIZE + 1);
    expect(ids.at(-1)).toBe("the-last-one");
    const calls = stub.callsOn("unified_provider_tests");
    expect(
      calls.filter(([method]) => method === "range").map(([, args]) => args),
    ).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(calls).toContainEqual(["order", ["id", { ascending: true }]]);
  });

  it("asks once when the list fits in one page", async () => {
    const stub = answerWith([{ id: "a", in_stock: false }]);
    await fetchSoldOutTestIds();
    expect(stub.queries).toHaveLength(1);
  });

  it("fails the whole read when a later page fails, so no part list is used", async () => {
    const stub = queryStub((_, calls) =>
      firstRowAsked(calls) === 0
        ? { data: fullPage, error: null }
        : { data: null, error: { message: "timeout" } },
    );
    db.from.mockImplementation(stub.from);
    await expect(fetchSoldOutTestIds()).rejects.toMatchObject({
      message: "timeout",
    });
  });
});
