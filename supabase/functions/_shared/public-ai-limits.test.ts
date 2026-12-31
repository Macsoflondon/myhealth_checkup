import { strict as assert } from "node:assert";
import {
  AI_DAILY_GLOBAL_LIMIT,
  DAILY_LIMIT,
  dailyLimitHit,
  GLOBAL_DAILY_CLIENT_KEY,
  GLOBAL_DAILY_ENDPOINT,
  reservePaidCall,
  visitorLimitReached,
} from "./public-ai-limits.ts";

/** A database that counts as daily_limit_hit does, one call at a time. */
function database(
  counts: Record<string, number> = {},
  options: { down?: boolean; minute?: boolean } = {},
) {
  const calls: string[] = [];
  /** What each short limit was asked to allow: requests, then seconds. */
  const short: unknown[][] = [];
  return {
    short,
    calls,
    counts,
    rpc: async (name: string, args: Record<string, unknown>) => {
      await Promise.resolve();
      calls.push(`${name} ${args["p_endpoint"]}`);
      if (options.down) return { data: null, error: { message: "down" } };
      if (name === "rate_limit_hit") {
        short.push([args["p_limit"], args["p_window_seconds"]]);
        return { data: options.minute ?? true, error: null };
      }
      const key = `${args["p_endpoint"]}|${args["p_client_key"]}`;
      const used = counts[key] ?? 0;
      if (used >= Number(args["p_limit"])) return { data: 0, error: null };
      counts[key] = used + 1;
      return { data: used + 1, error: null };
    },
  };
}

const CEILING = `${GLOBAL_DAILY_ENDPOINT}|${GLOBAL_DAILY_CLIENT_KEY}`;

async function quietly(run: (warnings: unknown[][]) => Promise<void>) {
  const original = console.warn;
  const warnings: unknown[][] = [];
  console.warn = (...args: unknown[]) => warnings.push(args);
  try {
    await run(warnings);
  } finally {
    console.warn = original;
  }
}

Deno.test(
  "each tool counts its own visitors by minute and by day",
  async () => {
    assert.equal(DAILY_LIMIT, 30);
    const first = database();
    assert.equal(await visitorLimitReached(first, "tool", "abc"), null);
    assert.deepEqual(first.calls, [
      "rate_limit_hit tool",
      "daily_limit_hit tool-daily",
    ]);
    // 8 requests in 60 seconds, the owner's decision of 27/11/2026.
    assert.deepEqual(first.short, [[8, 60]]);

    const full = database({ "tool-daily|abc": DAILY_LIMIT });
    assert.equal(await visitorLimitReached(full, "tool", "abc"), "day");
    assert.equal(await visitorLimitReached(full, "other", "abc"), null);

    const fast = database({}, { minute: false });
    assert.equal(await visitorLimitReached(fast, "tool", "abc"), "minute");
    assert.deepEqual(fast.counts, {});
  },
);

Deno.test(
  "a counter that is down never blocks a visitor, never spends, and is not called a full ceiling",
  async () => {
    await quietly(async () => {
      const db = database({}, { down: true });
      assert.equal(await visitorLimitReached(db, "tool", "abc"), null);
      assert.equal(await reservePaidCall(db), "unavailable");
      await assert.rejects(dailyLimitHit(db, "account-daily", "abc", 5));
    });
  },
);

Deno.test("two requests in the same moment both get a paid call", async () => {
  const db = database({ [CEILING]: 9 });
  assert.deepEqual(
    await Promise.all([reservePaidCall(db), reservePaidCall(db)]),
    ["reserved", "reserved"],
  );
  assert.equal(db.counts[CEILING], 11);
  // One statement each: nothing is read first and written after.
  assert.equal(db.calls.length, 2);
});

Deno.test(
  "the shared ceiling stops at 1,000 paid calls in 24 hours",
  async () => {
    assert.equal(AI_DAILY_GLOBAL_LIMIT, 1000);
    await quietly(async (warnings) => {
      const db = database({ [CEILING]: 999 });
      assert.equal(await reservePaidCall(db), "reserved");
      assert.equal(warnings.length, 1);
      assert.equal(await reservePaidCall(db), "full");
      assert.equal(db.counts[CEILING], 1000);
    });
  },
);
