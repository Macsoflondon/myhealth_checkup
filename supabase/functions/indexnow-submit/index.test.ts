import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  USER_ID,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const PAGES = ["/", "/compare", "/faqs"];

async function send(
  token: string,
  options: {
    caller?: Caller;
    answer?: number;
    logFails?: boolean;
    body?: string;
  } = {},
) {
  const logged: Record<string, unknown>[] = [];
  let sent = 0;
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    options.caller ?? {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url.includes("/admin_activity_log"))
          logged.push(JSON.parse(String(init?.body)));
        return await fake(input, init);
      };
      const response = await handler(
        new Request("https://test.local/indexnow-submit", {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: options.body ?? "{}",
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url) => {
      if (url.pathname.endsWith("/auth/v1/admin/users"))
        return Response.json({}, { status: 401 });
      if (url.pathname === "/sitemap.xml")
        return new Response(
          PAGES.map(
            (page) => `<loc>https://myhealthcheckup.co.uk${page}</loc>`,
          ).join(""),
        );
      if (url.hostname === "api.indexnow.org") {
        sent++;
        return new Response(null, { status: options.answer ?? 200 });
      }
      if (url.pathname.endsWith("/admin_activity_log"))
        return options.logFails
          ? Response.json({ message: "down" }, { status: 500 })
          : new Response(null, { status: 201 });
      return null;
    },
  );
  return { ...result!, logged, sent };
}

Deno.test("each send leaves one row: who, how many, taken or not", async () => {
  const taken = await send(userToken("aal2"));
  assertEquals([taken.status, taken.sent], [200, 1]);
  assertEquals([taken.body["submitted"], taken.body["recorded"]], [3, true]);
  assertEquals(taken.logged, [
    {
      admin_user_id: USER_ID,
      action: "indexnow_submitted",
      resource_type: "search_engines",
      resource_name: "IndexNow",
      new_value: { source: "sitemap", submitted: 3, total: 3, status: 200 },
      success: true,
      error_message: null,
    },
  ]);

  const refused = await send(SERVICE_KEY, { answer: 429 });
  assertEquals([refused.status, refused.body["submitted"]], [429, 0]);
  assertEquals(
    refused.logged.map((row) => [
      row["admin_user_id"],
      row["success"],
      row["error_message"],
    ]),
    [[null, false, "IndexNow took 0 of 3 addresses (HTTP 429)."]],
  );
});

Deno.test(
  "a send the log could not take still answers, and says so",
  async () => {
    const { status, body } = await send(userToken("aal2"), { logFails: true });
    assertEquals([status, body["recorded"]], [200, false]);
  },
);

Deno.test(
  "nobody else may send, and nothing is sent or logged for them",
  async () => {
    const cases: Array<[string, Caller, number]> = [
      ["", {}, 401],
      [userToken("aal1"), {}, 403],
      [userToken("aal2"), { isAdmin: false }, 403],
      [userToken("aal2"), { status: "suspended" }, 403],
    ];
    for (const [token, caller, expected] of cases) {
      const { status, sent, logged } = await send(token, { caller });
      assertEquals([status, sent, logged], [expected, 0, []]);
    }
    const bad = await send(userToken("aal2"), { body: "{" });
    assertEquals([bad.status, bad.sent, bad.logged], [400, 0, []]);
  },
);
