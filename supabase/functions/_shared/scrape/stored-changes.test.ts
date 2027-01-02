import { assertEquals } from "jsr:@std/assert@1.0.19";
import { createClient } from "npm:@supabase/supabase-js@2";
import { fakeDatabase, withFakeNetwork } from "../testing/fake-database.ts";
import { automaticallyRetired } from "./listing-rules.ts";
import { readRetired } from "./listing-writes.ts";
import { changedColumns, stampChecked } from "./stored-changes.ts";

Deno.test(
  "only a column that differs is a change, however it is stored",
  () => {
    const stored = {
      price: "49.00",
      fee: 0,
      note: null,
      list: ["TSH"],
      on: false,
      description: "Ours",
    };
    assertEquals(
      changedColumns(stored, {
        price: 49,
        fee: 0,
        note: undefined,
        list: ["TSH"],
        on: false,
        description: "Ours",
        last_validated_at: "now",
        description_generated_at: "now",
      }),
      null,
    );
    // Zero is not empty, false is not empty, an order is part of a list.
    for (const [column, value] of [
      ["price", 49.01],
      ["price", null],
      ["fee", null],
      ["note", 0],
      ["note", ""],
      ["list", ["TSH", "T3"]],
      ["list", null],
      ["on", null],
      ["on", true],
      // Never read back, so it cannot be called the same.
      ["unread", null],
    ] as const)
      assertEquals(changedColumns(stored, { [column]: value }), {
        [column]: value,
      });
  },
);

Deno.test(
  "the dates go with a change, the description's only with its text",
  () => {
    const next = {
      price: 50,
      description: "Ours",
      last_validated_at: "now",
      description_generated_at: "now",
    };
    assertEquals(changedColumns({ price: 49, description: "Ours" }, next), {
      price: 50,
      last_validated_at: "now",
    });
    assertEquals(changedColumns({ price: 50, description: "Old" }, next), {
      description: "Ours",
      last_validated_at: "now",
      description_generated_at: "now",
    });
  },
);

const db = () => createClient("https://database.test", "test-only-key");

Deno.test("unchanged tests are marked a hundred at a time", async () => {
  const rows = Array.from({ length: 230 }, (_, i) => ({
    id: `t${i}`,
    provider_id: i === 229 ? "other" : "randox",
  }));
  const ids = rows.map(({ id }) => id);
  const database = fakeDatabase({ provider_tests: rows });
  const problem = await withFakeNetwork(
    database,
    () => null,
    () => stampChecked(db(), "randox", ids, { last_validated_at: "now" }),
  );
  assertEquals(problem, null);
  assertEquals(
    database.writes.map((write) => write.ids.length),
    // Another provider's test is never marked.
    [100, 100, 29],
  );
  const refused = fakeDatabase({}, { failing: ["provider_tests"] });
  await withFakeNetwork(
    refused,
    () => null,
    async () =>
      assertEquals(
        await stampChecked(db(), "randox", ids, {}),
        "230 unchanged tests could not be marked as checked",
      ),
  );
});

Deno.test(
  "a person's decision past the thousandth change log row still counts",
  async () => {
    const at = (minute: number) =>
      new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
    const entry = (id: string, type: string, minute: number) => ({
      provider_id: "randox",
      provider_test_id: id,
      change_type: type,
      created_at: at(minute),
    });
    const changes = Array.from({ length: 1000 }, (_, i) =>
      entry("a", i % 2 ? "delisted_auto" : "relisted_auto", i),
    );
    changes.push(entry("a", "delisted_manual", 1000));
    changes.push(entry("a", "delisted_auto", 1001));
    // Cut at a thousand, it reads as a job's delisting.
    assertEquals(automaticallyRetired(changes.slice(0, 1000)).has("a"), true);
    const read = (size: number) =>
      withFakeNetwork(
        fakeDatabase({ product_change_log: changes.slice(0, size) }),
        () => null,
        () => readRetired(db(), "randox", ["a"]),
      );
    assertEquals([...((await read(1002)) ?? [])], []);
    // A log of exactly one full page ends with an empty one.
    assertEquals([...((await read(1000)) ?? [])], ["a"]);
  },
);
