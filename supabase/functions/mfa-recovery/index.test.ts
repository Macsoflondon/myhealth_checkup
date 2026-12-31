// The deployed entry point, against a fake Supabase: who is asked what, and
// in which order, when a code is redeemed.
import { strict as assert } from "node:assert";
import {
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const send = async (
  handler: (request: Request) => Promise<Response> | Response,
  body: unknown,
  token: string | null = userToken("aal1"),
) => {
  const response = await handler(
    new Request("https://functions.test/mfa-recovery", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json() };
};

Deno.test(
  "a redeem attempt is counted, checked against the stored codes and logged",
  async () => {
    await withFakeSupabase({}, async (work) => {
      const handler = await captureHandler(() => import("./index.ts"));
      const answer = await send(handler, { code: "AAAAA-AAAAA" });
      // The fake holds no code, so the code is wrong.
      assert.equal(answer.status, 400);
      assert.equal(answer.body.reason, "wrong_code");
      assert.deepEqual(work, [
        "POST database.test/rest/v1/rpc/rate_limit_hit",
        "GET database.test/rest/v1/mfa_backup_codes",
        "POST database.test/rest/v1/protected_call_log",
      ]);
    });
  },
);

Deno.test("over the limit, the stored codes are not read at all", async () => {
  await withFakeSupabase(
    {},
    async (work) => {
      const handler = await captureHandler(() => import("./index.ts?limited"));
      const answer = await send(handler, { code: "AAAAA-AAAAA" });
      assert.equal(answer.status, 429);
      assert.equal(answer.body.reason, "rate_limited");
      assert.ok(!work.some((request) => request.includes("mfa_backup_codes")));
      assert.ok(!work.some((request) => request.includes("/auth/v1/admin")));
    },
    {},
    (url) =>
      url.pathname.endsWith("/rpc/rate_limit_hit")
        ? Response.json(false)
        : null,
  );
});

Deno.test(
  "new codes go to the database function, never straight into the table",
  async () => {
    let stored = 0;
    await withFakeSupabase(
      {},
      async (work) => {
        const handler = await captureHandler(() => import("./index.ts?issue"));
        const refused = await send(handler, { action: "issue" });
        assert.equal(refused.status, 403);
        assert.equal(stored, 0);
        const answer = await send(
          handler,
          { action: "issue" },
          userToken("aal2"),
        );
        assert.equal(answer.status, 200);
        assert.equal(answer.body.codes.length, 10);
        assert.equal(stored, 1);
        assert.ok(
          !work.some((request) => request.endsWith("/mfa_backup_codes")),
        );
      },
      {},
      (url) => {
        if (!url.pathname.endsWith("/rpc/store_mfa_backup_codes")) return null;
        stored += 1;
        return Response.json(10);
      },
    );
  },
);

Deno.test("without a token nothing is asked of the database", async () => {
  await withFakeSupabase({}, async (work) => {
    const handler = await captureHandler(() => import("./index.ts?visitor"));
    assert.equal(
      (await send(handler, { code: "AAAAA-AAAAA" }, null)).status,
      401,
    );
    assert.deepEqual(work, []);
  });
});
