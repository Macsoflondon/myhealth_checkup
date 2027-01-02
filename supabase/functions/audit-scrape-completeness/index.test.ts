// The retired completeness audit answers 410 and sends nothing. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

Deno.test("a call is refused and reaches no other server", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => {
    requests++;
    return Promise.resolve(new Response("", { status: 200 }));
  };
  try {
    const response = await handler(
      new Request("https://test.local/audit-scrape-completeness", {
        method: "POST",
        headers: { Authorization: "Bearer anything" },
        body: "{}",
      }),
    );
    assertEquals(response.status, 410);
    assertEquals(typeof (await response.json()).error, "string");
    assertEquals(requests, 0);
  } finally {
    globalThis.fetch = original;
  }
});
