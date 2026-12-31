import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  CALLS_A_MINUTE,
  healthCheckAge,
  type HealthAgeDeps,
} from "./handler.ts";

const NOW = Date.parse("2027-01-04T12:00:00Z");
const calls: Array<Record<string, unknown>> = [];
const deps = (
  newest: string | null | Error,
  limiter: unknown = true,
): HealthAgeDeps => ({
  client: {
    rpc: (_name, args) => {
      calls.push(args);
      return Promise.resolve(
        limiter instanceof Error
          ? { data: null, error: limiter }
          : { data: limiter, error: null },
      );
    },
  },
  secret: "test-key",
  newestCheck: () =>
    newest instanceof Error ? Promise.reject(newest) : Promise.resolve(newest),
  now: () => NOW,
});
const ask = async (d: HealthAgeDeps, method = "GET") => {
  const res = await healthCheckAge(
    new Request("https://x.test/functions/v1/health-check-age", {
      method,
      headers: { "x-forwarded-for": "203.0.113.9" },
    }),
    d,
  );
  return { status: res.status, text: await res.text(), headers: res.headers };
};

Deno.test("answers the age and nothing else while the check runs", async () => {
  const { status, text, headers } = await ask(deps("2027-01-04T11:54:48Z"));
  assertEquals([status, JSON.parse(text)], [200, { age_seconds: 312 }]);
  assertEquals(headers.get("cache-control"), "no-store");
  assertEquals(headers.has("access-control-allow-origin"), false);
});

Deno.test("half an hour is the limit", async () => {
  assertEquals((await ask(deps("2027-01-04T11:30:00Z"))).status, 200);
  const stopped = await ask(deps("2027-01-04T11:29:59Z"));
  assertEquals(
    [stopped.status, JSON.parse(stopped.text)],
    [503, { age_seconds: 1801 }],
  );
});

Deno.test("a clock a little ahead is not a stop", async () => {
  const { status, text } = await ask(deps("2027-01-04T12:00:05Z"));
  assertEquals([status, JSON.parse(text)], [200, { age_seconds: 0 }]);
});

Deno.test(
  "no check, a date that is none and a database that is down are 503, with no database text",
  async () => {
    for (const newest of [null, "", new Error("password for user postgres")]) {
      const { status, text } = await ask(deps(newest));
      assertEquals(status, 503);
      assertEquals(text.includes("postgres"), false);
    }
  },
);

Deno.test("HEAD gives the same status and no body", async () => {
  assertEquals((await ask(deps("2027-01-04T11:59:00Z"), "HEAD")).status, 200);
  const stopped = await ask(deps("2027-01-04T09:00:00Z"), "HEAD");
  assertEquals([stopped.status, stopped.text], [503, ""]);
  assertEquals((await ask(deps(null), "POST")).status, 405);
});

Deno.test(
  "counts a caller by a keyed hash, and a counter that is down changes nothing",
  async () => {
    calls.length = 0;
    assertEquals((await ask(deps("2027-01-04T11:59:00Z", false))).status, 429);
    assertEquals(calls[0]?.["p_limit"], CALLS_A_MINUTE);
    assertEquals(JSON.stringify(calls).includes("203.0.113.9"), false);
    assertEquals(
      (await ask(deps("2027-01-04T11:59:00Z", new Error("down")))).status,
      200,
    );
  },
);
