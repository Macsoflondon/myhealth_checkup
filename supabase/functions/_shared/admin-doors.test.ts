// The admin functions that change or send something, each asked by callers who
// must be refused, and what the admin check itself answers when it fails.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "./testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  USER_ID,
  userToken,
  withFakeSupabase,
} from "./testing/admin-scenarios.ts";

const doors = {
  "soc-cluster": await captureHandler(() => import("../soc-cluster/index.ts")),
  "soc-action": await captureHandler(() => import("../soc-action/index.ts")),
  "siem-export": await captureHandler(() => import("../siem-export/index.ts")),
};
const verify = await captureHandler(
  () => import("../verify-admin-mfa/index.ts"),
);
const SITE = "https://myhealthcheckup.co.uk";

for (const [name, handler] of Object.entries(doors))
  Deno.test(`${name}: only an active admin with two-step sign-in`, async () => {
    const callers: Array<[string, Caller, number]> = [
      ["", {}, 401],
      ["Basic abc", {}, 401],
      [`Bearer ${userToken("aal1")}`, {}, 403],
      [`Bearer ${userToken("aal2")}`, { isAdmin: false }, 403],
      [`Bearer ${userToken("aal2")}`, { status: "suspended" }, 403],
      [`Bearer ${userToken("aal2")}`, { profileLookupFails: true }, 503],
    ];
    for (const [authorization, caller, status] of callers)
      await withFakeSupabase(
        caller,
        async (work) => {
          const response = await handler(
            new Request(`https://test.local/${name}`, {
              method: "POST",
              headers: authorization ? { authorization } : {},
              body: "{}",
            }),
          );
          await response.body?.cancel();
          assertEquals([response.status, work], [status, []], authorization);
        },
        {},
        // A forged service token is asked about, and the answer is no.
        (url) =>
          url.pathname.endsWith("/auth/v1/admin/users")
            ? Response.json({}, { status: 401 })
            : null,
      );
  });

async function ask(
  respond: (url: URL) => Response | null,
  headers: Record<string, string> = {
    authorization: `Bearer ${userToken("aal2")}`,
    origin: SITE,
  },
  method = "POST",
  caller: Caller = {},
) {
  let result:
    | {
        status: number;
        body: Record<string, unknown> | null;
        origin: string | null;
      }
    | undefined;
  await withFakeSupabase(
    caller,
    async () => {
      const response = await verify(
        new Request("https://test.local/verify-admin-mfa", { method, headers }),
      );
      const text = await response.text();
      result = {
        status: response.status,
        body: text.startsWith("{") ? JSON.parse(text) : null,
        origin: response.headers.get("access-control-allow-origin"),
      };
    },
    { SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY },
    respond,
  );
  return result!;
}

Deno.test(
  "verify-admin-mfa: a failed check never says who is an admin",
  async () => {
    const failures: Array<[string, number, number]> = [
      ["/user_roles", 500, 500],
      ["/auth/v1/user", 401, 401],
      // An outage of the sign-in service must not read as an expired session:
      // the page signs the admin out on a 401.
      ["/auth/v1/user", 500, 503],
    ];
    for (const [path, answered, status] of failures) {
      const result = await ask((url) =>
        url.pathname.endsWith(path)
          ? Response.json({ message: "down" }, { status: answered })
          : null,
      );
      assertEquals(result.status, status, `${path} ${answered}`);
      assertEquals(Object.keys(result.body ?? {}), ["error"]);
    }
  },
);

Deno.test("verify-admin-mfa: only the site may read the answer", async () => {
  const answers = () => null;
  assertEquals((await ask(answers)).origin, SITE);
  const elsewhere = {
    authorization: `Bearer ${userToken("aal2")}`,
    origin: "https://evil.example",
  };
  assertEquals((await ask(answers, elsewhere)).origin, null);
  assertEquals((await ask(answers, elsewhere, "OPTIONS")).origin, null);
  assertEquals((await ask(answers, { origin: SITE }, "OPTIONS")).status, 200);
});

Deno.test("verify-admin-mfa: a suspended admin is not an admin", async () => {
  const factors = [{ id: USER_ID, factor_type: "totp", status: "verified" }];
  const roleAndDevice = (url: URL) =>
    url.pathname.endsWith("/user_roles")
      ? Response.json([{ role: "admin" }])
      : url.pathname.endsWith("/auth/v1/user")
        ? Response.json({ id: USER_ID, email: "admin@example.com", factors })
        : null;
  const asked = (caller: Caller) =>
    ask(roleAndDevice, undefined, "POST", caller);
  const active = await asked({});
  assertEquals(
    [active.status, active.body?.["isAdmin"], active.body?.["mfaVerified"]],
    [200, true, true],
  );
  for (const status of ["suspended", "deleted"] as const) {
    const refused = await asked({ status });
    assertEquals([refused.status, refused.body?.["isAdmin"]], [200, false]);
  }
  // Not known is an error. It never says "no", which would send an admin away.
  const unread = await asked({ profileLookupFails: true });
  assertEquals(
    [unread.status, Object.keys(unread.body ?? {})],
    [500, ["error"]],
  );
});
