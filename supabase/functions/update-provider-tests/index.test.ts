// The retired listing writer answers 410 and writes nothing, even with the
// service key. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));

Deno.test("a call with the service key changes no listing", async () => {
  let status = 0;
  await withFakeSupabase({}, async (work) => {
    const response = await handler(
      new Request("https://test.local/update-provider-tests", {
        method: "POST",
        headers: { Authorization: `Bearer ${SERVICE_KEY}` },
      }),
    );
    status = response.status;
    assertEquals(typeof (await response.json()).error, "string");
    assertEquals(work, []);
  });
  assertEquals(status, 410);
});
