import {
  assertEquals,
  assertRejects,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  GLOBAL_CLIENT_KEY,
  hmacHex,
  ipRateKey,
  outboundEmailAllowed,
  rateLimitHit,
  UNKNOWN_CLIENT_KEY,
  type RateLimitClient,
} from "./rate-limit.ts";
import {
  INVALID_JSON_MESSAGE,
  invalidJsonResponse,
  readJsonBody,
} from "./request-body.ts";

function client(
  result: { data: unknown; error: unknown },
  calls: unknown[] = [],
): RateLimitClient {
  return {
    rpc: (name, args) => {
      calls.push({ name, args });
      return Promise.resolve(result);
    },
  };
}

Deno.test("ipRateKey hashes the trusted IP and never returns it", async () => {
  const headers = new Headers({ "cf-connecting-ip": "203.0.113.9" });
  const key = await ipRateKey(headers, "secret");
  assertEquals(key, await hmacHex("secret", "203.0.113.9"));
  assertEquals(key.length, 64);
  assertEquals(key.includes("203.0.113.9"), false);
});

Deno.test("ipRateKey ignores a caller-supplied forwarding list", async () => {
  const headers = new Headers({ "x-forwarded-for": "198.51.100.1" });
  assertEquals(await ipRateKey(headers, "secret"), UNKNOWN_CLIENT_KEY);
});

Deno.test("ipRateKey refuses to hash without a secret", async () => {
  const headers = new Headers({ "cf-connecting-ip": "203.0.113.9" });
  await assertRejects(() => ipRateKey(headers, undefined));
});

Deno.test(
  "rateLimitHit passes the limit to rate_limit_hit and reads its answer",
  async () => {
    const calls: unknown[] = [];
    assertEquals(
      await rateLimitHit(
        client({ data: true, error: null }, calls),
        "web-vitals",
        "k",
        30,
      ),
      true,
    );
    assertEquals(calls, [
      {
        name: "rate_limit_hit",
        args: {
          p_endpoint: "web-vitals",
          p_client_key: "k",
          p_limit: 30,
          p_window_seconds: 60,
        },
      },
    ]);
    assertEquals(
      await rateLimitHit(
        client({ data: false, error: null }),
        "web-vitals",
        "k",
        30,
      ),
      false,
    );
    await assertRejects(() =>
      rateLimitHit(
        client({ data: null, error: { code: "x" } }),
        "web-vitals",
        "k",
        30,
      ),
    );
  },
);

Deno.test(
  "outboundEmailAllowed uses one hourly key for everyone and fails closed",
  async () => {
    const calls: unknown[] = [];
    assertEquals(
      await outboundEmailAllowed(
        client({ data: true, error: null }, calls),
        "newsletter-subscribe",
        60,
      ),
      true,
    );
    assertEquals(calls, [
      {
        name: "rate_limit_hit",
        args: {
          p_endpoint: "newsletter-subscribe-email-global",
          p_client_key: GLOBAL_CLIENT_KEY,
          p_limit: 60,
          p_window_seconds: 3600,
        },
      },
    ]);
    assertEquals(
      await outboundEmailAllowed(
        client({ data: false, error: null }),
        "submit-complaint",
        30,
      ),
      false,
    );
    assertEquals(
      await outboundEmailAllowed(
        client({ data: null, error: { code: "x" } }),
        "submit-complaint",
        30,
      ),
      false,
    );
  },
);

Deno.test("readJsonBody never throws on a malformed body", async () => {
  const bad = await readJsonBody(
    new Request("http://x", { method: "POST", body: "{not json" }),
  );
  assertEquals(bad.ok, false);
  const empty = await readJsonBody(new Request("http://x", { method: "POST" }));
  assertEquals(empty.ok, false);
  const good = await readJsonBody(
    new Request("http://x", { method: "POST", body: '{"a":1}' }),
  );
  assertEquals(good, { ok: true, value: { a: 1 } });
});

Deno.test("invalidJsonResponse is a fixed 400", async () => {
  const res = invalidJsonResponse({ "Access-Control-Allow-Origin": "*" });
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { error: INVALID_JSON_MESSAGE });
});
