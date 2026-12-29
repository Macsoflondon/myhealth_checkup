// What happens to a price alert whose email is refused. Needs no network.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

// The email client is made when the module loads.
Deno.env.set("RESEND_API_KEY", "key-for-tests");
const handler = await captureHandler(() => import("./index.ts"));

async function check(resend: () => Response, markFails = false) {
  const marked: string[] = [];
  let mails = 0;
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      const response = await handler(
        new Request("https://test.local/price-alert-checker", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url, method) => {
      if (url.hostname === "api.resend.com") {
        mails++;
        return resend();
      }
      if (url.pathname.endsWith("/price_alert_preferences")) {
        if (method === "PATCH") {
          marked.push(url.searchParams.get("id") ?? "");
          return markFails
            ? Response.json({ message: "down" }, { status: 500 })
            : new Response(null, { status: 204 });
        }
        return Response.json([
          {
            id: "alert",
            user_id: "22222222-2222-4222-8222-222222222222",
            test_id: "t1",
            provider: "medichecks",
            threshold_percentage: 5,
            last_alerted_at: null,
          },
        ]);
      }
      if (url.pathname.endsWith("/price_history"))
        return Response.json([
          {
            test_id: "t1",
            provider: "medichecks",
            old_price: 100,
            new_price: 80,
            change_percentage: -20,
            changed_at: new Date().toISOString(),
          },
        ]);
      if (url.pathname.includes("/auth/v1/admin/users/"))
        return Response.json({ id: "user", email: "member@example.test" });
      if (url.pathname.endsWith("/provider_tests"))
        return Response.json({ test_name: "Iron" });
      return null;
    },
  );
  return { ...result!, marked, mails };
}

Deno.test("an accepted email is marked as sent", async () => {
  const result = await check(() => Response.json({ id: "mail" }));
  assertEquals(
    [result.status, result.body["success"], result.mails],
    [200, true, 1],
  );
  assertEquals(result.marked, ["eq.alert"]);
});

Deno.test(
  "a refused email is not marked as sent, and the run fails",
  async () => {
    const result = await check(() =>
      Response.json(
        {
          statusCode: 403,
          name: "validation_error",
          message: "The domain is not verified",
        },
        { status: 403 },
      ),
    );
    assertEquals(
      [result.status, result.body["success"], result.marked],
      [502, false, []],
    );
    assertEquals(
      result.body["error"],
      "1 price alert could not be sent or marked as sent.",
    );
  },
);

Deno.test(
  "an email that cannot be marked as sent makes the run fail",
  async () => {
    const result = await check(() => Response.json({ id: "mail" }), true);
    assertEquals(result.status, 502);
  },
);
