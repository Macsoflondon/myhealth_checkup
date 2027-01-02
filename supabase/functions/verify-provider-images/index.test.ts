import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import { allowedPicture } from "./hosts.ts";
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
  const opened: string[] = [];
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
      if (url.hostname === "medichecks.com") {
        opened.push(url.href);
        const to = url.searchParams.get("to");
        if (to)
          return new Response(null, { status: 302, headers: { location: to } });
        return new Response(null, { headers: { "content-type": "image/png" } });
      }
      if (url.hostname === "metadata.example") opened.push(url.href);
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
  return { ...result!, stored, opened };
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

Deno.test("the host is read from the address, not found in its text", () => {
  for (const [provider, address] of [
    ["medichecks", "https://other.example/medichecks.com.png"],
    ["medichecks", "https://medichecks.com.other.example/a.png"],
    ["medichecks", "https://notmedichecks.com/a.png"],
    ["medichecks", "https://medichecks.com@other.example/a.png"],
    ["medichecks", "http://medichecks.com/a.png"],
    ["medichecks", "https://medichecks.com:8443/a.png"],
    [
      "medichecks",
      "https://127.0.0.1/clvuioagsgfadynuvodj.supabase.co/storage/a.png",
    ],
    ["medichecks", "https://clvuioagsgfadynuvodj.supabase.co/rest/v1/a.png"],
    [
      "london-medical-laboratory",
      "https://s3.eu-west-2.amazonaws.com/other/a.png",
    ],
    ["a-new-provider", "https://other.example/a.png"],
    ["toString", "https://other.example/a.png"],
    ["medichecks", "not an address"],
  ])
    assertEquals(allowedPicture(provider!, address!), null, address);
  for (const [provider, address] of [
    ["medichecks", "https://www.medichecks.com/a.png"],
    ["medichecks", "https://MEDICHECKS.com/a.png"],
    ["a-new-provider", `${STORED}/a.png`],
    ["medical-diagnosis", "https://www.medical-diagnosis.co.uk/a.png"],
    [
      "london-medical-laboratory",
      "https://s3.eu-west-2.amazonaws.com/images.londonmedicallaboratory.co.uk/a.png",
    ],
  ])
    assertEquals(allowedPicture(provider!, address!)?.protocol, "https:");
});

Deno.test(
  "a redirect is followed only to the provider's own hosts",
  async () => {
    const at = (to: string) =>
      `https://medichecks.com/a.png?to=${encodeURIComponent(to)}`;
    const { stored, opened } = await check(SERVICE_KEY, {
      tests: [
        test("inside", at("/b.png"), "medichecks"),
        test("outside", at("https://metadata.example/b.png"), "medichecks"),
        test(
          "loop",
          at(
            "https://medichecks.com/a.png?to=/a.png%3Fto%3D%252Fa.png%253Fto%253D%25252Fa.png%25253Fto%25253D%2525252Fb.png",
          ),
          "medichecks",
        ),
      ],
    });
    assertEquals(
      Object.fromEntries(
        stored.map((row) => [row["test_name"], row["status"]]),
      ),
      { inside: "ok", outside: "wrong_host", loop: "unreachable" },
    );
    assertEquals(
      opened.some((url) => new URL(url).hostname === "metadata.example"),
      false,
    );
  },
);
