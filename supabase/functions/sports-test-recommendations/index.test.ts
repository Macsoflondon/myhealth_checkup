// The retired function answers 410 and reads or writes nothing, even with
// the service key. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));

Deno.test(
  "sports-test-recommendations is retired: 410 and no database work",
  async () => {
    let status = 0;
    await withFakeSupabase({}, async (work) => {
      const response = await handler(
        new Request("https://test.local/sports-test-recommendations", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
          body: "{}",
        }),
      );
      status = response.status;
      assertEquals(typeof (await response.json()).error, "string");
      assertEquals(work, []);
    });
    assertEquals(status, 410);
  },
);
