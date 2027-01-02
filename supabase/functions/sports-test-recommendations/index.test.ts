// The retired function answers 410 and asks no AI service. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

const ask = (method: string, body?: string) =>
  handler(
    new Request("https://test.local/sports-test-recommendations", {
      method,
      headers: {
        Authorization: "Bearer any",
        "content-type": "application/json",
      },
      body,
    }),
  );

Deno.test(
  "sports-test-recommendations: a signed-in call is refused and sends nothing",
  async () => {
    const original = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = () => {
      requests++;
      return Promise.resolve(Response.json({}));
    };
    try {
      for (const body of ['{"goal":"energy"}', "not json"]) {
        const response = await ask("POST", body);
        assertEquals(response.status, 410);
        assertEquals(typeof (await response.json()).error, "string");
      }
      assertEquals(requests, 0);
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test(
  "sports-test-recommendations: a preflight request is answered",
  async () => {
    assertEquals((await ask("OPTIONS")).status, 200);
  },
);
