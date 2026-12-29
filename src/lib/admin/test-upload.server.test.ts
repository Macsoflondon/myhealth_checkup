import { beforeEach, describe, expect, it, vi } from "vitest";

type Reply = { data: unknown; error: unknown };
const db = vi.hoisted(() => ({
  replies: new Map<string, { data: unknown; error: unknown }>(),
  writes: [] as { table: string; method: string; payload: unknown }[],
  insertReplies: [] as { data: unknown; error: unknown }[],
}));

/** A stand-in for the query builder: every filter chains, awaiting replies. */
function builder(table: string) {
  const reply = (): Reply => db.replies.get(table) ?? { data: [], error: null };
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "in", "eq", "order", "range", "limit"])
    chain[method] = () => chain;
  chain["then"] = (
    resolve: (value: Reply) => unknown,
    reject: (reason: unknown) => unknown,
  ) => Promise.resolve(reply()).then(resolve, reject);
  for (const method of ["insert", "update", "upsert", "delete"])
    chain[method] = (payload: unknown) => {
      db.writes.push({ table, method, payload });
      const answer = () =>
        Promise.resolve(
          table === "provider_tests"
            ? (db.insertReplies.shift() ?? { data: { id: "new" }, error: null })
            : { data: null, error: null },
        );
      return {
        select: () => ({ maybeSingle: answer }),
        then: (resolve: (value: Reply) => unknown) => answer().then(resolve),
      };
    };
  return chain;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => builder(table) },
}));

import {
  addBundledTestsToCatalogue,
  readTestUploadPlan,
} from "./test-upload.server";

const catalogueWrites = () =>
  db.writes.filter((write) => write.table === "provider_tests");

beforeEach(() => {
  db.replies.clear();
  db.writes.length = 0;
  db.insertReplies.length = 0;
});

describe("adding tests from the built-in list", () => {
  it("only ever inserts, and only what a listing may take from the list", async () => {
    const results = await addBundledTestsToCatalogue(
      ["medichecks-testosterone"],
      "admin-1",
    );
    expect(results).toEqual([
      {
        id: "medichecks-testosterone",
        name: "Testosterone Blood Test",
        ok: true,
        message: "Added.",
      },
    ]);
    expect(catalogueWrites()).toEqual([
      {
        table: "provider_tests",
        method: "insert",
        payload: {
          provider_id: "medichecks",
          test_name: "Testosterone Blood Test",
          price: 29,
          url: "https://www.medichecks.com/products/testosterone-blood-test",
          category: "Hormone",
          is_active: true,
          home_kit_available: null,
          gp_review_included: null,
        },
      },
    ]);
  });

  it("compares again on the server: a test listed since is not written", async () => {
    db.replies.set("provider_tests", {
      data: [
        {
          id: "live",
          provider_id: "medichecks",
          test_name: "Testosterone Blood Test",
          url: "https://www.medichecks.com/products/testosterone-blood-test",
          price: 19,
          is_active: true,
        },
      ],
      error: null,
    });
    const [result] = await addBundledTestsToCatalogue(
      ["medichecks-testosterone"],
      "admin-1",
    );
    expect(result).toMatchObject({ ok: false });
    expect(catalogueWrites()).toEqual([]);
  });

  it("writes nothing for a refused test or an id that is not in the list", async () => {
    const results = await addBundledTestsToCatalogue(
      ["lml-general-health", "made-up"],
      "admin-1",
    );
    expect(results).toEqual([
      expect.objectContaining({ id: "lml-general-health", ok: false }),
    ]);
    expect(catalogueWrites()).toEqual([]);
  });

  it("says why the database turned a test down", async () => {
    db.insertReplies.push(
      { data: null, error: { code: "23505" } },
      { data: null, error: null },
      { data: null, error: { code: "42501" } },
    );
    const results = await addBundledTestsToCatalogue(
      ["medichecks-testosterone", "medichecks-male-hormone", "medichecks-iron"],
      "admin-1",
    );
    expect(results.map((result) => [result.ok, result.message])).toEqual([
      [false, "The catalogue already has a test with this name."],
      [false, "This product is kept off the site."],
      [false, "The database refused it."],
    ]);
  });

  it("logs who added what", async () => {
    await addBundledTestsToCatalogue(["medichecks-iron"], "admin-1");
    expect(db.writes.at(-1)).toMatchObject({
      table: "admin_activity_log",
      payload: [
        {
          admin_user_id: "admin-1",
          action: "test_upload",
          new_value: { added: ["Iron Blood Test"], not_added: [] },
          success: true,
        },
      ],
    });
  });

  it("stops when a check cannot be read, so nothing looks new by mistake", async () => {
    for (const table of [
      "provider_tests",
      "provider_test_exclusions",
      "product_change_log",
    ]) {
      db.replies.clear();
      db.replies.set(table, { data: null, error: { message: "timeout" } });
      await expect(readTestUploadPlan(), table).rejects.toThrow();
    }
  });
});
