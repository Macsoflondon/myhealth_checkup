// The retired server answers 410 and names the one the site publishes.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

Deno.test(
  "every call is refused with the published server's address",
  async () => {
    const card = JSON.parse(
      Deno.readTextFileSync(
        new URL("../../../src/discovery/mcp.json", import.meta.url),
      ),
    );
    for (const method of ["GET", "POST"]) {
      const response = await handler(
        new Request("https://test.local/mcp-public", { method }),
      );
      assertEquals(response.status, 410);
      const { error } = await response.json();
      assertEquals(error.endsWith(` ${card.transport.endpoint}`), true);
    }
  },
);
