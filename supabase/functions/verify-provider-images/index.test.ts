import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const STORED = "https://clvuioagsgfadynuvodj.supabase.co/storage/v1/kit";
const test = (
  id: string,
  image_url: string | null,
  provider_id = "randox",
) => ({
  id,
  provider_id,
  category: "Heart",
  provider_test_id: id,
  test_name: id,
  image_url,
});
const TESTS = [
  test("good", `${STORED}/good.png`),
  test("none", null),
  test("flag", "https://randoxhealth.com/gb.png"),
  test("gone", `${STORED}/gone.png`),
  test("page", `${STORED}/page.html`),
  test("elsewhere", "https://images.example.com/x.jpg", "sports-blood-tests"),
];

async function check(
  token: string,
  options: {
    caller?: Caller;
    tests?: unknown;
    insertFails?: boolean;
    query?: string;
  } = {},
) {
  const stored: Array<Record<string, unknown>> = [];
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    options.caller ?? {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url.includes("/provider_image_audit"))
          stored.push(...JSON.parse(String(init?.body)));
        return await fake(input, init);
      };
      const response = await handler(
        new Request(
          `https://test.local/verify-provider-images${options.query ?? ""}`,
          {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          },
        ),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url) => {
      if (url.pathname.endsWith("/auth/v1/admin/users"))
        return Response.json({}, { status: 401 });
      if (url.pathname.endsWith("/provider_tests"))
        return options.tests === null
          ? Response.json({ message: "down" }, { status: 500 })
          : Response.json(options.tests ?? TESTS);
      if (url.pathname.endsWith("/provider_image_audit"))
        return options.insertFails
          ? Response.json({ message: "denied" }, { status: 403 })
          : new Response(null, { status: 201 });
      if (url.pathname.endsWith("gone.png"))
        return new Response(null, { status: 404 });
      if (url.hostname === "clvuioagsgfadynuvodj.supabase.co")
        return new Response(null, {
          headers: {
            "content-type": url.pathname.endsWith(".png")
              ? "image/png"
              : "text/html",
          },
        });
      return null;
    },
  );
  return { ...result!, stored };
}

Deno.test(
  "an admin with two-step sign-in and the scheduled call get the counts",
  async () => {
    for (const token of [userToken("aal2"), SERVICE_KEY]) {
      const { status, body, stored } = await check(token);
      assertEquals([status, body["ok"], body["checked"]], [200, true, 6]);
      assertEquals(body["counts"], {
        ok: 1,
        missing: 1,
        placeholder: 1,
        unreachable: 1,
        wrong_type: 1,
        wrong_host: 1,
      });
      assertEquals(stored.length, 6);
      assertEquals(new Set(stored.map((row) => row["run_id"])).size, 1);
    }
  },
);

Deno.test("nobody else may start it", async () => {
  const cases: Array<[string, Caller, number]> = [
    ["", {}, 401],
    [userToken("aal1"), {}, 403],
    [userToken("aal2"), { isAdmin: false }, 403],
    [userToken("aal2"), { status: "suspended" }, 403],
    [userToken("aal2"), { profileLookupFails: true }, 503],
  ];
  for (const [token, caller, expected] of cases) {
    const { status, stored } = await check(token, { caller });
    assertEquals([status, stored], [expected, []]);
  }
});

Deno.test("a check that read or stored nothing is a failure", async () => {
  // It used to answer 200 when the results could not be written.
  assertEquals(
    await check(SERVICE_KEY, { insertFails: true }).then((r) => [
      r.status,
      r.body["error"],
    ]),
    [500, "The images were checked, but the results could not be stored."],
  );
  assertEquals((await check(SERVICE_KEY, { tests: null })).status, 500);
  assertEquals((await check(SERVICE_KEY, { tests: [] })).status, 500);
  assertEquals(
    (await check(SERVICE_KEY, { query: "?provider=%27" })).status,
    400,
  );
});
