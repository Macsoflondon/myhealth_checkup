import { beforeEach, describe, expect, it, vi } from "vitest";

type Reply = { data: unknown; error: unknown };
const db = vi.hoisted(() => ({
  reads: {} as Record<string, { data: unknown; error: unknown }>,
  writes: [] as {
    table: string;
    method: string;
    payload: unknown;
    filters: unknown[];
  }[],
  updateReply: { data: [{ id: "t1" }], error: null } as {
    data: unknown;
    error: unknown;
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const read = (): Promise<Reply> =>
        Promise.resolve(db.reads[table] ?? { data: null, error: null });
      const reader: Record<string, unknown> = {
        maybeSingle: read,
        limit: read,
      };
      for (const method of ["select", "eq"]) reader[method] = () => reader;
      const write = (method: string) => (payload: unknown) => {
        const entry = { table, method, payload, filters: [] as unknown[] };
        db.writes.push(entry);
        const chain = {
          eq: (column: string, value: unknown) => {
            entry.filters.push([column, value]);
            return chain;
          },
          select: () => Promise.resolve(db.updateReply),
          then: (resolve: (value: Reply) => unknown) =>
            Promise.resolve({ data: null, error: null }).then(resolve),
        };
        return chain;
      };
      return { ...reader, update: write("update"), insert: write("insert") };
    },
  },
}));

import { applyProviderList } from "./biomarker-apply.server";

const run = (item: Record<string, unknown> = {}) => ({
  data: {
    id: "r1",
    provider_id: "medical-diagnosis",
    finished_at: new Date(Date.now() - 3_600_000).toISOString(),
    metadata: {
      biomarker_check: { part: 1, compared: 1, match: 0, differ: 1 },
      review_items: [
        {
          kind: "biomarkers",
          message: "List differs",
          test_id: "t1",
          test_name: "Kidney Profile",
          stored: ["Creatinine", "Magnesium"],
          provider: ["Creatinine", "Urea"],
          ...item,
        },
      ],
    },
  },
  error: null,
});
const test = (extra: Record<string, unknown> = {}) => ({
  data: {
    id: "t1",
    provider_id: "medical-diagnosis",
    test_name: "Kidney Profile",
    biomarkers_list: ["Creatinine", "Magnesium"],
    updated_at: "2026-12-29T00:16:00Z",
    ...extra,
  },
  error: null,
});
const catalogueWrites = () =>
  db.writes.filter((write) => write.table === "provider_tests");

beforeEach(() => {
  db.writes.length = 0;
  db.updateReply = { data: [{ id: "t1" }], error: null };
  db.reads = {
    scrape_runs: run(),
    provider_tests: test(),
    known_scrape_junk_labels: { data: [{ label: "Malti" }], error: null },
  };
});

describe("using a provider's biomarker list", () => {
  it("writes the list the sync read, and keeps the old one in the log", async () => {
    const result = await applyProviderList("r1", "t1", "admin-1");
    expect(result).toEqual({
      ok: true,
      message:
        "Kidney Profile now lists 2 biomarkers. Public pages follow within a few minutes.",
    });
    expect(catalogueWrites()).toEqual([
      {
        table: "provider_tests",
        method: "update",
        payload: {
          biomarkers_list: ["Creatinine", "Urea"],
          biomarker_count: 2,
          biomarkers_not_stated: false,
        },
        filters: [
          ["id", "t1"],
          ["is_active", true],
          ["updated_at", "2026-12-29T00:16:00Z"],
        ],
      },
    ]);
    expect(db.writes.at(-1)).toMatchObject({
      table: "admin_activity_log",
      payload: [
        {
          admin_user_id: "admin-1",
          action: "biomarker_list_applied",
          old_value: { biomarkers_list: ["Creatinine", "Magnesium"] },
          success: true,
        },
      ],
    });
  });

  it.each([
    ["holds a page label", run({ provider: ["Creatinine", "Malti"] }), test()],
    ["is only a number", run({ provider: null, provider_count: 6 }), test()],
    ["is for another test", run({ test_id: "t2" }), test()],
    [
      "was read before ours changed",
      run(),
      test({ biomarkers_list: ["Urea"] }),
    ],
    ["is for a retired test", run(), { data: null, error: null }],
    ["belongs to a run that is gone", { data: null, error: null }, test()],
    ["cannot be read", { data: null, error: { message: "timeout" } }, test()],
  ])(
    "writes nothing when the provider's list %s",
    async (_label, runs, tests) => {
      db.reads["scrape_runs"] = runs;
      db.reads["provider_tests"] = tests;
      expect((await applyProviderList("r1", "t1", "admin-1")).ok).toBe(false);
      expect(catalogueWrites()).toEqual([]);
    },
  );

  it("does not claim success when the row changed in between", async () => {
    db.updateReply = { data: [], error: null };
    expect(await applyProviderList("r1", "t1", "admin-1")).toMatchObject({
      ok: false,
      message: expect.stringContaining("Nothing was written"),
    });
  });
});
