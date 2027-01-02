// The retired job answers 410 and touches no table. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

const call = (method: string) =>
  handler(
    new Request("https://test.local/refresh-live-comparison-panels", {
      method,
      headers: { Authorization: "Bearer any" },
    }),
  );

Deno.test("a scheduled call is refused and sends nothing", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => {
    requests++;
    return Promise.resolve(Response.json([]));
  };
  try {
    const response = await call("POST");
    assertEquals(response.status, 410);
    assertEquals(typeof (await response.json()).error, "string");
    assertEquals(requests, 0);
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test("a preflight request is answered", async () => {
  assertEquals((await call("OPTIONS")).status, 200);
});
