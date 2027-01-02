// What an admin reads when the check itself fails: our words, never the
// service's or the runtime's. Needs no network: the project is a fake.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const PROBE = "33333333-3333-4333-8333-333333333333";

/** Runs the check with this answer to each request about the probe account. */
async function check(probe: (method: string) => Response) {
  let answered: [number, Record<string, unknown>] = [0, {}];
  await withFakeSupabase(
    {},
    async () => {
      const response = await handler(
        new Request("https://test.local/check-leaked-password-protection", {
          method: "POST",
          headers: { Authorization: `Bearer ${userToken("aal2")}` },
        }),
      );
      answered = [response.status, await response.json()];
    },
    {},
    (url, method) =>
      url.pathname.includes("/auth/v1/admin/users") ? probe(method) : null,
  );
  return { status: answered[0], body: answered[1] };
}

Deno.test("a probe account that stays is named, the cause is not", async () => {
  const { status, body } = await check((method) =>
    method === "DELETE"
      ? Response.json(
          { msg: "relation secret_table is broken" },
          { status: 500 },
        )
      : Response.json({ id: PROBE, email: "probe@probe.invalid" }),
  );
  assertEquals(status, 200);
  const detail = String(body["detail"]);
  assertEquals(
    detail.endsWith(
      `The probe user ${PROBE} could not be deleted and must be removed by hand.`,
    ),
    true,
    detail,
  );
  assertEquals(JSON.stringify(body).includes("secret_table"), false);
});

Deno.test("a request that failed is answered in our words", async () => {
  const { status, body } = await check(() => {
    throw new RangeError("secret_function is not defined");
  });
  assertEquals(
    [status, body["status"], body["detail"]],
    [
      200,
      "unknown",
      "We cannot tell. The sign-in server did not answer the test. Try again.",
    ],
  );
});
