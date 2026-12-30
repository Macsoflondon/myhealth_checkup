// Hiding a provider must leave the record the live syncs need to undo it.
import { assertEquals, assertRejects } from "jsr:@std/assert@1.0.19";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  automaticallyRetired,
  type ListingChange,
} from "../_shared/scrape/listing-rules.ts";
import { hideListedTests } from "./hide.ts";

type Row = Record<string, unknown>;

function database(logFails = false) {
  const tests: Row[] = [
    { id: "a", provider_id: "randox", is_active: true, price: 40 },
    { id: "b", provider_id: "randox", is_active: true, price: null },
    { id: "off", provider_id: "randox", is_active: false, price: 9 },
    { id: "other", provider_id: "clinilabs", is_active: true, price: 9 },
  ];
  const log: Row[] = [];
  const update = (patch: Row) => {
    const filters: Array<(row: Row) => boolean> = [];
    const run = () => {
      const hit = tests.filter((row) => filters.every((keep) => keep(row)));
      for (const row of hit) Object.assign(row, patch);
      return Promise.resolve({ data: hit, error: null });
    };
    const chain = {
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return chain;
      },
      in(column: string, values: unknown[]) {
        filters.push((row) => values.includes(row[column]));
        return chain;
      },
      select: run,
      then: (done: (value: unknown) => unknown) => run().then(done),
    };
    return chain;
  };
  const db = {
    from: (table: string) =>
      table === "provider_tests"
        ? { update }
        : {
            insert(rows: Row[]) {
              if (logFails)
                return Promise.resolve({ error: new Error("log down") });
              log.push(...rows);
              return Promise.resolve({ error: null });
            },
          },
  } as unknown as SupabaseClient;
  const active = () => tests.filter((t) => t.is_active).map((t) => t.id);
  return { db, log, active };
}

Deno.test(
  "every hidden test can be brought back by the live sync",
  async () => {
    const { db, log, active } = database();
    assertEquals(await hideListedTests(db, "randox"), 2);
    assertEquals(active(), ["other"]);
    const retired = automaticallyRetired(
      log.map((row) => ({
        ...row,
        created_at: "2026-12-30T10:00:00Z",
      })) as unknown as ListingChange[],
    );
    // "off" was hidden earlier by a person and stays their decision.
    assertEquals([...retired].sort(), ["a", "b"]);
  },
);

Deno.test(
  "nothing stays hidden when the record cannot be written",
  async () => {
    const { db, active } = database(true);
    await assertRejects(() => hideListedTests(db, "randox"), Error, "log down");
    assertEquals(active(), ["a", "b", "other"]);
  },
);

Deno.test("a provider with no listed test writes nothing", async () => {
  const { db, log } = database();
  assertEquals(await hideListedTests(db, "unknown"), 0);
  assertEquals(log, []);
});
