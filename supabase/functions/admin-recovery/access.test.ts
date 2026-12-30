import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  USER_ID,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const target = { id: OTHER_ID, email: "other@example.com" };

const call = (body: unknown) =>
  handler(
    new Request("https://test.local/admin-recovery", {
      method: "POST",
      headers: { Authorization: `Bearer ${userToken("aal2")}` },
      body: JSON.stringify(body),
    }),
  );

interface Scenario {
  /** The one account that is not active. */
  suspended?: string;
  /** The one account that no longer holds the admin role. */
  demoted?: string;
  /** The issuer's account was deleted, which clears issued_by. */
  issuerDeleted?: boolean;
}

const respond = (scenario: Scenario) => (url: URL, method: string) => {
  if (url.pathname.endsWith("/user_roles"))
    return Response.json(
      url.searchParams.get("user_id") === `eq.${scenario.demoted}`
        ? []
        : [{ role: "admin" }],
    );
  if (url.pathname.endsWith("/user_profiles"))
    return Response.json([
      {
        account_status:
          url.searchParams.get("user_id") === `eq.${scenario.suspended}`
            ? "suspended"
            : "active",
      },
    ]);
  if (url.pathname.endsWith("/admin/users"))
    return Response.json({ users: [target] });
  if (url.hostname === "api.resend.com") return Response.json({ id: "mail" });
  if (url.pathname.endsWith("/admin_recovery_tokens") && method === "GET")
    return Response.json([
      {
        id: "token-row",
        target_user_id: OTHER_ID,
        target_email: target.email,
        issued_by: scenario.issuerDeleted ? null : USER_ID,
        used_at: null,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      },
    ]);
  if (url.pathname.endsWith("/admin_recovery_tokens") && method === "PATCH")
    return Response.json([{ id: "token-row" }]);
  return null;
};

const issue = { action: "issue", email: target.email };
const redeem = {
  action: "redeem",
  email: target.email,
  token: "test-token",
  newPassword: "test-password-long",
};

const cases: [string, unknown, Scenario, number][] = [
  ["an active admin can issue a token", issue, {}, 200],
  [
    "a suspended admin cannot issue a token",
    issue,
    { suspended: USER_ID },
    403,
  ],
  [
    "no token is issued for a suspended admin",
    issue,
    { suspended: OTHER_ID },
    403,
  ],
  ["an active admin can redeem a token", redeem, {}, 200],
  [
    "a suspended admin cannot redeem a token",
    redeem,
    { suspended: OTHER_ID },
    403,
  ],
  [
    "a suspended issuer's token is refused",
    redeem,
    { suspended: USER_ID },
    403,
  ],
  ["a demoted issuer's token is refused", redeem, { demoted: USER_ID }, 403],
  ["a deleted issuer's token is refused", redeem, { issuerDeleted: true }, 403],
];

for (const [name, body, scenario, expected] of cases)
  Deno.test(`admin-recovery: ${name}`, () =>
    withFakeSupabase(
      {} satisfies Caller,
      async (work) => {
        const response = await call(body);
        const answer = await response.json();
        assertEquals(response.status, expected, JSON.stringify(answer));
        // Refused calls create no token and change no password.
        if (expected === 403) assertEquals(work, []);
      },
      { RESEND_API_KEY: "test-key" },
      respond(scenario),
    ),
  );
