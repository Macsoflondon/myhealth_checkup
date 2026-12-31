import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "./testing/capture-handler.ts";
import { hmacHex } from "./rate-limit.ts";

const callers = [
  {
    name: "newsletter-subscribe",
    handler: await captureHandler(
      () => import("../newsletter-subscribe/index.ts"),
    ),
    body: { email: "test@example.com", consent: true },
  },
  {
    name: "submit-complaint",
    handler: await captureHandler(() => import("../submit-complaint/index.ts")),
    body: {
      name: "Test",
      email: "test@example.com",
      category: "feedback",
      message: "A sufficiently long test message.",
      consent: true,
    },
  },
  {
    name: "csp-report",
    handler: await captureHandler(() => import("../csp-report/index.ts")),
    body: {
      "csp-report": {
        "document-uri": "https://example.com",
        "violated-directive": "img-src",
      },
    },
  },
];

for (const caller of callers) {
  Deno.test(
    `${caller.name}: rate bucket trusts infrastructure, not caller forwarding`,
    async () => {
      const originalFetch = globalThis.fetch;
      const originalUrl = Deno.env.get("SUPABASE_URL");
      const originalKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      Deno.env.set("SUPABASE_URL", "https://database.test");
      Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
      const keys: string[] = [];
      // The limiter is the shared counter. Here it answers "over the limit".
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        const counter = /\/rpc\/rate_limit_(hit|add)$/.test(url.pathname);
        assertEquals(
          init?.method === "POST" && !counter,
          false,
          "exhausted rate limit must not write",
        );
        if (counter) {
          keys.push(JSON.parse(String(init?.body)).p_client_key);
          return Response.json(false);
        }
        return new Response(null, { status: 200 });
      };
      try {
        for (const headers of <Record<string, string>[]>[
          {
            "cf-connecting-ip": "192.0.2.1",
            "x-forwarded-for": "203.0.113.77",
          },
          { "x-real-ip": "192.0.2.2", "x-forwarded-for": "203.0.113.78" },
          { "x-forwarded-for": "203.0.113.79" },
        ]) {
          const response = await caller.handler(
            new Request(`https://test.local/${caller.name}`, {
              method: "POST",
              headers: { "content-type": "application/json", ...headers },
              body: JSON.stringify(caller.body),
            }),
          );
          assertEquals(response.status, 429);
          await response.text();
        }
        // The key is a keyed hash of the address the infrastructure gave,
        // never the forwarded one a caller can write, and never the address
        // itself. With no trusted address every caller shares one bucket.
        assertEquals(keys, [
          await hmacHex("test-only-key", "192.0.2.1"),
          await hmacHex("test-only-key", "192.0.2.2"),
          "unknown",
        ]);
        assertEquals(
          keys.some((key) => /192\.0\.2|203\.0\.113/.test(key)),
          false,
        );

        // One home IPv6 connection holds 2^64 addresses. It is one caller,
        // whichever of them it uses, and its neighbour is another.
        keys.length = 0;
        for (const address of [
          "2001:db8:1:2::1",
          "2001:db8:1:2:dead:beef:0:1",
          "2001:db8:1:3::1",
        ]) {
          const response = await caller.handler(
            new Request(`https://test.local/${caller.name}`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "cf-connecting-ip": address,
              },
              body: JSON.stringify(caller.body),
            }),
          );
          assertEquals(response.status, 429);
          await response.text();
        }
        const home = await hmacHex("test-only-key", "2001:db8:1:2::/64");
        assertEquals(keys, [
          home,
          home,
          await hmacHex("test-only-key", "2001:db8:1:3::/64"),
        ]);
      } finally {
        globalThis.fetch = originalFetch;
        if (originalUrl === undefined) Deno.env.delete("SUPABASE_URL");
        else Deno.env.set("SUPABASE_URL", originalUrl);
        if (originalKey === undefined)
          Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
        else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
      }
    },
  );
}
