// What a consumer is told when the email that carries their complaint is
// refused. Needs no network.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import { withFakeSupabase } from "../_shared/testing/admin-scenarios.ts";

Deno.env.set("RESEND_API_KEY", "key-for-tests");
const handler = await captureHandler(() => import("./index.ts"));

const complaint = {
  name: "A Consumer",
  email: "consumer@example.test",
  category: "complaint",
  message: "The price on your page did not match the provider page.",
  consent: true,
};

async function submit(resend: (call: number) => Response, body = complaint) {
  let mails = 0;
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      const response = await handler(
        new Request("https://test.local/submit-complaint", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url) => {
      if (url.hostname === "api.resend.com") return resend(++mails);
      if (url.pathname.endsWith("/api_rate_limits"))
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: {
            "content-type": "application/json",
            "content-range": "*/0",
          },
        });
      return null;
    },
  );
  return { ...result!, mails };
}

const sent = () => Response.json({ id: "mail-id" });
const refused = () =>
  Response.json(
    { name: "validation_error", message: "The domain is not verified." },
    { status: 403 },
  );

Deno.test("a complaint whose email is sent gets a reference", async () => {
  const { status, body, mails } = await submit(sent);
  assertEquals(status, 200);
  assertEquals(body.ok, true);
  assertEquals(typeof body.reference, "string");
  assertEquals(mails, 2);
});

Deno.test("a refused email is never reported as received", async () => {
  const { status, body, mails } = await submit(refused);
  assertEquals(status, 502);
  assertEquals(body.ok, undefined);
  assertEquals(body.reference, undefined);
  assertStringIncludes(String(body.error), "we have not received it");
  assertStringIncludes(String(body.error), "support@myhealthcheckup.co.uk");
  // The acknowledgement is not attempted once the complaint itself failed.
  assertEquals(mails, 1);
});

Deno.test(
  "a refused acknowledgement still counts: the complaint arrived",
  async () => {
    const { status, body } = await submit((call) =>
      call === 1 ? sent() : refused(),
    );
    assertEquals(status, 200);
    assertEquals(body.ok, true);
    assertEquals(typeof body.reference, "string");
  },
);

Deno.test("a missing name is refused before any email", async () => {
  const { status, mails } = await submit(sent, { ...complaint, name: "" });
  assertEquals(status, 400);
  assertEquals(mails, 0);
});
