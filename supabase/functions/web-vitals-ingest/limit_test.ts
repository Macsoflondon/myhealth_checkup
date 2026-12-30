import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { hmacHex, type RateLimitClient } from "../_shared/rate-limit.ts";
import { beaconAllowed, overLimitResponse } from "./limit.ts";

function counter(
  limit: number,
  calls: Record<string, unknown>[] = [],
): RateLimitClient {
  const counts = new Map<string, number>();
  return {
    rpc: (_name, args) => {
      calls.push(args);
      const key = `${args.p_endpoint}|${args.p_client_key}`;
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return Promise.resolve({ data: next <= limit, error: null });
    },
  };
}

Deno.test(
  "an address gets 30 beacons a minute, the 31st is refused",
  async () => {
    const calls: Record<string, unknown>[] = [];
    const client = counter(30, calls);
    const headers = new Headers({ "cf-connecting-ip": "203.0.113.7" });
    for (let i = 0; i < 30; i++)
      assertEquals(await beaconAllowed(client, headers, "s"), true);
    assertEquals(await beaconAllowed(client, headers, "s"), false);
    assertEquals(calls[0], {
      p_endpoint: "web-vitals",
      p_client_key: await hmacHex("s", "203.0.113.7"),
      p_limit: 30,
      p_window_seconds: 60,
    });
    const other = new Headers({ "cf-connecting-ip": "203.0.113.8" });
    assertEquals(await beaconAllowed(client, other, "s"), true);
  },
);

Deno.test("a counter failure lets the beacon through", async () => {
  const broken: RateLimitClient = {
    rpc: () => Promise.resolve({ data: null, error: { code: "x" } }),
  };
  assertEquals(
    await beaconAllowed(
      broken,
      new Headers({ "cf-connecting-ip": "203.0.113.7" }),
      "s",
    ),
    true,
  );
});

Deno.test("over the limit answers 204 with no body", async () => {
  const res = overLimitResponse({ "Access-Control-Allow-Origin": "*" });
  assertEquals(res.status, 204);
  assertEquals(await res.text(), "");
});
