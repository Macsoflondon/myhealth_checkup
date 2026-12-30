import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));
const post = (body: unknown) =>
  new Request("https://test.local/auth-throttle", {
    method: "POST",
    body: JSON.stringify(body),
  });

Deno.test(
  "retired throttle answers 410 and reveals no attempt state",
  async () => {
    for (const outcome of ["check", "failure"]) {
      const res = await handler(post({ email: "reader@example.com", outcome }));
      assertEquals(res.status, 410);
      assertEquals(await res.json(), { error: "Gone" });
    }
  },
);

Deno.test("retired throttle answers 410 to any method", async () => {
  const res = await handler(
    new Request("https://test.local/auth-throttle", { method: "GET" }),
  );
  assertEquals(res.status, 410);
  await res.body?.cancel();
});
