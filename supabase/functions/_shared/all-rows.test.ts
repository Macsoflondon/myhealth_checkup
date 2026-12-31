import { strict as assert } from "node:assert";
import { allRows } from "./all-rows.ts";

const table = (size: number) => {
  const asked: [number, number][] = [];
  return {
    asked,
    page: (from: number, to: number) => {
      asked.push([from, to]);
      const length = Math.max(0, Math.min(size, to + 1) - from);
      return Promise.resolve({
        data: Array.from({ length }, (_, i) => from + i),
        error: null,
      });
    },
  };
};

Deno.test("a read of more than 1,000 rows comes back whole", async () => {
  for (const size of [0, 1, 999, 1_000, 1_001, 2_500]) {
    const { page, asked } = table(size);
    const rows = await allRows<number>(page);
    assert.equal(rows.length, size);
    assert.equal(new Set(rows).size, size);
    assert.equal(asked.length, Math.floor(size / 1_000) + 1);
  }
});

Deno.test(
  "a failed page fails the read, and an endless one is a fault",
  async () => {
    await assert.rejects(
      allRows((from) =>
        Promise.resolve(
          from === 0
            ? { data: Array(1_000).fill(1), error: null }
            : { data: null, error: new Error("down") },
        ),
      ),
      /down/,
    );
    await assert.rejects(
      allRows(() =>
        Promise.resolve({ data: Array(1_000).fill(1), error: null }),
      ),
      /did not end/,
    );
  },
);
