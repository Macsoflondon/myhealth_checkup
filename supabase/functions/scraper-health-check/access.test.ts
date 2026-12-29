import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
// An allowed call checks an empty provider list and answers 200.
const ALLOWED = 200;

const cases: [string, Caller, string, number][] = [
  ["the service key is accepted", { isAdmin: false }, SERVICE_KEY, ALLOWED],
  [
    "an active admin with two-step sign-in is accepted",
    {},
    userToken("aal2"),
    ALLOWED,
  ],
  [
    "a suspended admin is refused",
    { status: "suspended" },
    userToken("aal2"),
    403,
  ],
  ["an admin without two-step sign-in is refused", {}, userToken("aal1"), 403],
  ["a member is refused", { isAdmin: false }, userToken("aal2"), 403],
  [
    "a failed status lookup is refused",
    { profileLookupFails: true },
    userToken("aal2"),
    503,
  ],
  ["a call with no token is refused", {}, "", 401],
];

for (const [name, caller, token, expected] of cases)
  Deno.test(`scraper-health-check: ${name}`, () =>
    withFakeSupabase(
      caller,
      async (work) => {
        const response = await handler(
          new Request("https://test.local/scraper-health-check", {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: "{}",
          }),
        );
        const body = await response.json();
        assertEquals(response.status, expected, JSON.stringify(body));
        if (expected !== ALLOWED) assertEquals(work, []);
        else assertEquals(body.success, true);
      },
      {},
    ),
  );

Deno.test(
  "scraper-health-check: a provider it could not count makes the run fail",
  () =>
    withFakeSupabase(
      {},
      async () => {
        const response = await handler(
          new Request("https://test.local/scraper-health-check", {
            method: "POST",
            headers: { Authorization: `Bearer ${SERVICE_KEY}` },
            body: "{}",
          }),
        );
        const body = await response.json();
        assertEquals([response.status, body.success], [500, false]);
        assertEquals(
          body.error,
          "1 provider check could not be done or stored.",
        );
      },
      {},
      (url, method) => {
        if (url.pathname.endsWith("/scraping_jobs") && method === "GET")
          return Response.json([
            {
              provider_id: "randox",
              status: "completed",
              expected_min_tests: 37,
              last_test_count: 44,
            },
          ]);
        if (url.pathname.endsWith("/provider_tests"))
          return new Response(null, { status: 500 });
        return null;
      },
    ),
);
