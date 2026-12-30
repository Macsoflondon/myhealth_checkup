// The retired page reader answers 410 and sends nothing. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

Deno.test(
  "a request to read a provider page is refused without a fetch",
  async () => {
    const original = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = () => {
      requests++;
      return Promise.resolve(new Response("", { status: 200 }));
    };
    try {
      const response = await handler(
        new Request("https://test.local/popular-test-website-data", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            items: [
              {
                id: "11111111-1111-4111-8111-111111111111",
                provider_id: "lola-health",
                url: "https://lolahealth.com/products/anything",
                test_name: "Anything",
              },
            ],
          }),
        }),
      );
      assertEquals(response.status, 410);
      assertEquals(typeof (await response.json()).error, "string");
      assertEquals(requests, 0);
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test("a preflight request is answered", async () => {
  const response = await handler(
    new Request("https://test.local/popular-test-website-data", {
      method: "OPTIONS",
    }),
  );
  assertEquals(response.status, 200);
});
