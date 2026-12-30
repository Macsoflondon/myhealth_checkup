// The retired function answers 410 to every caller, the service key included,
// and sends nothing. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

Deno.test("backfill-turnaround is retired: 410, no request sent", async () => {
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => {
    requests++;
    return Promise.resolve(Response.json([]));
  };
  try {
    const response = await handler(
      new Request("https://test.local/backfill-turnaround", {
        method: "POST",
        headers: { authorization: "Bearer test-key" },
        body: "{}",
      }),
    );
    assertEquals(response.status, 410);
    assertEquals(typeof (await response.json()).error, "string");
    assertEquals(requests, 0);
  } finally {
    globalThis.fetch = original;
    Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
  }
});
