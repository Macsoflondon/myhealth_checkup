import { strict as assert } from "node:assert";
import { createClient } from "npm:@supabase/supabase-js@2.51.0";
import {
  AI_DAILY_GLOBAL_LIMIT,
  DAILY_LIMIT,
  DAILY_WINDOW_MS,
  decideDailyWindow,
  GLOBAL_DAILY_CLIENT_KEY,
  GLOBAL_DAILY_ENDPOINT,
  reservePaidCall,
  visitorLimitReached,
} from "./public-ai-limits.ts";

const now = Date.parse("2026-10-19T12:00:00Z");
const at = (msAgo: number) => new Date(now - msAgo).toISOString();

Deno.test("a visitor gets 30 requests in a rolling 24 hours", () => {
  assert.equal(DAILY_LIMIT, 30);
  const decide = (count: number, msAgo = 1000) =>
    decideDailyWindow(
      { request_count: count, window_start: at(msAgo) },
      DAILY_LIMIT,
      now,
    );
  assert.deepEqual(decideDailyWindow(null, DAILY_LIMIT, now), {
    allowed: true,
    action: "start",
  });
  assert.deepEqual(decide(29), {
    allowed: true,
    action: "increment",
    nextCount: 30,
  });
  assert.deepEqual(decide(30), { allowed: false });
  assert.deepEqual(decide(30, DAILY_WINDOW_MS), {
    allowed: true,
    action: "start",
  });
});

interface Row {
  id: string;
  endpoint: string;
  client_key: string;
  request_count: number;
  window_start: string;
}

/** A database holding these counter rows, and what was written to it. */
function database(
  rows: Row[],
  options: { down?: boolean; minute?: boolean } = {},
) {
  const writes: { method: string; body: Record<string, unknown> }[] = [];
  const db = createClient("https://database.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        if (options.down)
          return Response.json({ message: "x" }, { status: 500 });
        if (url.pathname.endsWith("/rpc/rate_limit_hit"))
          return Response.json(options.minute ?? true);
        const eq = (name: string) =>
          url.searchParams.get(name)?.replace(/^eq\./, "");
        if (method === "GET")
          return Response.json(
            rows.filter(
              (row) =>
                row.endpoint === eq("endpoint") &&
                row.client_key === eq("client_key"),
            ),
          );
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        writes.push({ method, body });
        if (method === "PATCH") {
          const hit = rows.find(
            (row) =>
              row.id === eq("id") &&
              String(row.request_count) === eq("request_count"),
          );
          return Response.json(hit ? [{ id: hit.id }] : []);
        }
        return new Response(null, { status: 201 });
      },
    },
  });
  return { db, writes };
}

const counter = (endpoint: string, key: string, count: number): Row => ({
  id: "row-1",
  endpoint,
  client_key: key,
  request_count: count,
  window_start: new Date(Date.now() - 1000).toISOString(),
});

Deno.test(
  "each tool counts its own visitors by minute and by day",
  async () => {
    const first = database([]);
    assert.equal(await visitorLimitReached(first.db, "tool", "abc"), null);
    assert.equal(first.writes[0]?.body["endpoint"], "tool-daily");

    const full = database([counter("tool-daily", "abc", DAILY_LIMIT)]);
    assert.equal(await visitorLimitReached(full.db, "tool", "abc"), "day");
    assert.equal(await visitorLimitReached(full.db, "other", "abc"), null);

    const fast = database([], { minute: false });
    assert.equal(await visitorLimitReached(fast.db, "tool", "abc"), "minute");
    assert.equal(fast.writes.length, 0);
  },
);

Deno.test(
  "a counter that is down never blocks a visitor and never spends",
  async () => {
    const original = console.warn;
    console.warn = () => {};
    try {
      const { db } = database([], { down: true });
      assert.equal(await visitorLimitReached(db, "tool", "abc"), null);
      assert.equal(await reservePaidCall(db), false);
    } finally {
      console.warn = original;
    }
  },
);

Deno.test(
  "the shared ceiling stops at 1,000 paid calls in 24 hours",
  async () => {
    assert.equal(AI_DAILY_GLOBAL_LIMIT, 1000);
    const at999 = database([
      counter(GLOBAL_DAILY_ENDPOINT, GLOBAL_DAILY_CLIENT_KEY, 999),
    ]);
    const original = console.warn;
    const warnings: unknown[] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      assert.equal(await reservePaidCall(at999.db), true);
      assert.equal(at999.writes[0]?.body["request_count"], 1000);
      assert.equal(warnings.length, 1);
    } finally {
      console.warn = original;
    }
    const at1000 = database([
      counter(GLOBAL_DAILY_ENDPOINT, GLOBAL_DAILY_CLIENT_KEY, 1000),
    ]);
    assert.equal(await reservePaidCall(at1000.db), false);
    assert.equal(at1000.writes.length, 0);
  },
);
