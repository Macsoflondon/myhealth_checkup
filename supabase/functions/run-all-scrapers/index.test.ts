// The run's report goes out through the shared sender, one email per admin.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import { LEGACY_SWITCH } from "../_shared/legacy-gate.ts";

const ADMINS = ["11111111-1111-4111-8111-111111111111", "2222"];

Deno.test(
  "the report is sent from our own address, one email each",
  async () => {
    Deno.env.set("SUPABASE_URL", "https://test.local");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    Deno.env.set("RESEND_API_KEY", "resend-key");
    Deno.env.set(LEGACY_SWITCH, "on");
    const inner = globalThis.fetch;
    const emails: { from: string; to: string[]; html: string }[] = [];
    let done = () => {};
    const finished = new Promise<void>((resolve) => (done = resolve));
    try {
      const handler = await captureHandler(() => import("./index.ts"));
      globalThis.fetch = (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        if (url.hostname === "api.resend.com") {
          emails.push(JSON.parse(String(init?.body)));
          if (emails.length === 2) done();
          return Promise.resolve(Response.json({ id: "e" }));
        }
        if (url.pathname.endsWith("/user_roles"))
          return Promise.resolve(
            Response.json(ADMINS.map((user_id) => ({ user_id }))),
          );
        if (url.pathname.endsWith("/admin/users"))
          return Promise.resolve(
            Response.json({
              users: [...ADMINS, "3333"].map((id) => ({
                id,
                email: `${id.slice(0, 4)}@example.com`,
              })),
            }),
          );
        return Promise.resolve(Response.json({ message: "Read 5 tests" }));
      };
      const response = await handler(
        new Request("https://test.local/run-all-scrapers", {
          method: "POST",
          headers: { Authorization: "Bearer service-key" },
          body: JSON.stringify({ providerId: "lola-health" }),
        }),
      );
      assertEquals(response.status, 202);
      await finished;
      // Let the run's last lines finish before the fake network goes.
      await new Promise((resolve) => setTimeout(resolve, 20));
    } finally {
      globalThis.fetch = inner;
      Deno.env.delete(LEGACY_SWITCH);
      Deno.env.delete("RESEND_API_KEY");
    }
    assertEquals(
      emails.map((e) => [e.from, e.to]),
      [
        [
          "YourHealth Checkup <support@myhealthcheckup.co.uk>",
          ["1111@example.com"],
        ],
        [
          "YourHealth Checkup <support@myhealthcheckup.co.uk>",
          ["2222@example.com"],
        ],
      ],
    );
    assertEquals(emails[0]?.html.includes("Read 5 tests"), true);
  },
);
