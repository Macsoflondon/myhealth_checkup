import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
// No Firecrawl key is set, so an allowed call stops with 500 before any
// scraping or write. A refused call never gets that far.
const ALLOWED = 500;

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
  Deno.test(`scrape-popular-tests: ${name}`, () =>
    withFakeSupabase(
      caller,
      async (work) => {
        const response = await handler(
          new Request("https://test.local/scrape-popular-tests", {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: "{}",
          }),
        );
        const body = await response.json();
        assertEquals(response.status, expected, JSON.stringify(body));
        if (expected !== ALLOWED) assertEquals(work, []);
        else
          assertEquals(
            body.error,
            "The key for Firecrawl, the service that opens the pages, is not set in the edge function secrets.",
          );
      },
      { FIRECRAWL_API_KEY: null },
    ),
  );
