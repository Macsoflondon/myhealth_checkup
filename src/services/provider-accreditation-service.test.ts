import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: db.from },
}));

import { fetchProviderAccreditations } from "./provider-accreditation-service";
import { fetchSoldOutTestIds } from "./sold-out-tests";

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
});
