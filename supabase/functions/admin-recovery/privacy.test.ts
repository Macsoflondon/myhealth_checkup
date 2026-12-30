import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));
const ip = "192.0.2.42";
const jwt = `e30.${btoa(JSON.stringify({ aal: "aal2" }))}.signature`;
const target = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@example.com",
};
for (const scenario of [
  "non-admin issue",
  "token issued",
  "invalid redemption",
  "token redeemed",
]) {
  Deno.test(
    `recovery diagnostics contain no address on ${scenario}`,
    async () => {
      const oldFetch = globalThis.fetch;
      const oldLog = console.log;
      const oldWarn = console.warn;
      const oldError = console.error;
      const logs: unknown[][] = [];
      const names = [
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "RESEND_API_KEY",
      ];
      const previous = names.map((name) => Deno.env.get(name));
      names.forEach((name) =>
        Deno.env.set(
          name,
          name === "SUPABASE_URL" ? "https://database.test" : "test-key",
        ),
      );
      console.log =
        console.warn =
        console.error =
          (...args: unknown[]) => {
            logs.push(args);
          };
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        const method =
          init?.method ?? (input instanceof Request ? input.method : "GET");
        if (url.hostname === "api.resend.com")
          return Response.json({ id: "message" });
        if (url.pathname.endsWith("/admin/users"))
          return Response.json({ users: [target] });
        if (url.pathname.endsWith("/user")) return Response.json(target);
        if (url.pathname.endsWith("/user_roles"))
          return Response.json(
            scenario === "non-admin issue" ? null : { role: "admin" },
          );
        if (url.pathname.endsWith("/admin_recovery_tokens") && method === "GET")
          return Response.json(
            scenario === "invalid redemption"
              ? null
              : {
                  id: "token-row",
                  target_user_id: target.id,
                  issued_by: "issuing-admin",
                  target_email: target.email,
                  used_at: null,
                  expires_at: new Date(Date.now() + 60000).toISOString(),
                },
          );
        if (
          url.pathname.endsWith("/admin_recovery_tokens") &&
          method === "PATCH"
        )
          return Response.json({ id: "token-row" });
        if (url.pathname.endsWith("/factors")) return Response.json([]);
        return Response.json(target);
      };
      try {
        const issue = scenario.includes("issue") || scenario === "token issued";
        const response = await handler(
          new Request("https://test.local/recovery", {
            method: "POST",
            headers: { authorization: `Bearer ${jwt}`, "cf-connecting-ip": ip },
            body: JSON.stringify(
              issue
                ? { action: "issue", email: target.email }
                : {
                    action: "redeem",
                    email: target.email,
                    token: "test-token",
                    newPassword: "test-password-long",
                  },
            ),
          }),
        );
        assertEquals(
          response.status,
          scenario === "non-admin issue"
            ? 403
            : scenario === "invalid redemption"
              ? 401
              : 200,
        );
        assertEquals(JSON.stringify(logs).includes(ip), false);
      } finally {
        globalThis.fetch = oldFetch;
        console.log = oldLog;
        console.warn = oldWarn;
        console.error = oldError;
        names.forEach((name, index) => {
          const value = previous[index];
          if (value === undefined) Deno.env.delete(name);
          else Deno.env.set(name, value);
        });
      }
    },
  );
}
