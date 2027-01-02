import { beforeEach, describe, expect, it, vi } from "vitest";

type Reply = { data: unknown; error: unknown };
const db = vi.hoisted(() => ({
  reads: {} as Record<string, { data: unknown; error: unknown }>,
  /** Writes with the service key. There must be none. */
  writes: [] as string[],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const read = (): Promise<Reply> =>
        Promise.resolve(db.reads[table] ?? { data: null, error: null });
      const reader: Record<string, unknown> = {
        maybeSingle: read,
        range: read,
      };
      for (const method of ["select", "eq", "order"])
        reader[method] = () => reader;
      const write = (method: string) => () => {
        db.writes.push(`${method} ${table}`);
        return Promise.resolve({ data: null, error: null });
      };
      return { ...reader, update: write("update"), insert: write("insert") };
    },
  },
}));

import { applyProviderList, type AdminRpc } from "./biomarker-apply.server";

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
const APPLIED = { data: { ok: true, biomarkers: 2 }, error: null };
const rpc = vi.fn<AdminRpc["rpc"]>();
const apply = () => applyProviderList("r1", "t1", { rpc });

beforeEach(() => {
  db.writes.length = 0;
  rpc.mockReset().mockResolvedValue(APPLIED);
  db.reads = {
    scrape_runs: run(),
    provider_tests: test(),
    known_scrape_junk_labels: { data: [{ label: "Malti" }], error: null },
  };
});

describe("using a provider's biomarker list", () => {
  it("changes and logs in one database step, with the admin's own sign-in", async () => {
    expect(await apply()).toEqual({
      ok: true,
      message:
        "Kidney Profile now lists 2 biomarkers. Public pages follow within a few minutes.",
    });
    expect(rpc.mock.calls).toEqual([
      [
        "admin_apply_biomarker_list",
        {
          p_run_id: "r1",
          p_test_id: "t1",
          p_updated_at: "2026-12-29T00:16:00Z",
        },
      ],
    ]);
    expect(db.writes).toEqual([]);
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
      expect((await apply()).ok).toBe(false);
      expect(rpc).not.toHaveBeenCalled();
      expect(db.writes).toEqual([]);
    },
  );

  it.each([
    [{ data: { ok: false, reason: "changed" }, error: null }, /changed while/],
    [{ data: { ok: false, reason: "no_list" }, error: null }, /no list/],
    [{ data: null, error: null }, /gave no answer/],
    [{ data: null, error: { code: "23514" } }, /Nothing was written/],
  ])(
    "does not claim success when the database answers %j",
    async (reply, message) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      rpc.mockResolvedValue(reply);
      expect(await apply()).toMatchObject({
        ok: false,
        message: expect.stringMatching(message),
      });
    },
  );
});
