// The retired function answers 410 and sends nothing. Needs no network:
// index.test.ts asks the deployed function, and runs only by hand.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

const ask = (method: string, body?: string) =>
  handler(
    new Request("https://test.local/send-test-notification", {
      method,
      headers: { Authorization: "Bearer any" },
      body,
    }),
  );

Deno.test(
  "send-test-notification: a signed-in call is refused and sends no email",
  async () => {
    const original = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = () => {
      requests++;
      return Promise.resolve(Response.json({}));
    };
    try {
      for (const response of [
        await ask("POST", '{"email":"someone@example.test"}'),
        await ask("GET"),
      ]) {
        assertEquals(response.status, 410);
        assertEquals(typeof (await response.json()).error, "string");
        assertEquals(response.headers.get("access-control-allow-origin"), "*");
      }
      assertEquals(requests, 0);
      assertEquals((await ask("OPTIONS")).status, 200);
    } finally {
      globalThis.fetch = original;
    }
  },
);
