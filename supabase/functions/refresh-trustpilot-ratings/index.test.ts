import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { PROVIDER_DOMAINS, readBusinessUnit } from "./trustpilot-api.ts";

const handler = await captureHandler(() => import("./index.ts"));
const unit = (domain: string, trustScore = 4.5, total = 2819) => ({
  id: "46d6a890000064000500e0c3",
  displayName: "A business",
  name: { identifying: domain, referring: [domain] },
  numberOfReviews: { total, usedForTrustScoreCalculation: total },
  score: { trustScore, stars: 4.5 },
  status: "active",
});

async function refresh(
  options: {
    key?: string | null;
    token?: string;
    caller?: Caller;
    answer?: (domain: string, call: number) => Response;
  } = {},
) {
  const asked: Array<{ host: string; domain: string; key: string | null }> = [];
  const writes: Array<Record<string, unknown>> = [];
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    options.caller ?? {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname.endsWith("/provider_ratings"))
          writes.push(
            (await request.clone().json()) as Record<string, unknown>,
          );
        if (!url.hostname.endsWith(".test"))
          asked.push({
            host: url.hostname,
            domain: url.searchParams.get("name") ?? "",
            key: request.headers.get("apikey"),
          });
        return await fake(input, init);
      };
      const response = await handler(
        new Request("https://test.local/refresh-trustpilot-ratings", {
          method: "POST",
          headers: { Authorization: `Bearer ${options.token ?? SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    { TRUSTPILOT_API_KEY: options.key === undefined ? "key" : options.key },
    (url) => {
      if (url.pathname.endsWith("/auth/v1/admin/users"))
        return Response.json({}, { status: 401 });
      if (url.pathname.endsWith("/provider_ratings"))
        return new Response(null, { status: 201 });
      if (url.hostname === "api.trustpilot.com") {
        const domain = url.searchParams.get("name") ?? "";
        return (
          options.answer?.(domain, asked.length) ?? Response.json(unit(domain))
        );
      }
      return null;
    },
  );
  return { ...result!, asked, writes };
}

Deno.test("without a key it asks nobody and answers an error", async () => {
  const { status, body, asked, writes } = await refresh({ key: null });
  assertEquals(
    [status, body["ok"], body["configured"], body["checked"]],
    [503, undefined, false, 0],
  );
  assertEquals(
    String(body["error"]).startsWith("No Trustpilot API key is set"),
    true,
  );
  assertEquals(asked, []);
  assertEquals(
    writes.map((row) => row["last_status"]),
    ["no_key"],
  );
  assertEquals("rating" in writes[0]! || "checked_at" in writes[0]!, false);
});

Deno.test(
  "with a key all nine providers are read from the official API, and only from there",
  async () => {
    const { status, body, asked, writes } = await refresh();
    assertEquals([status, body["checked"]], [200, 9]);
    assertEquals(
      new Set(asked.map((call) => call.host)),
      new Set(["api.trustpilot.com"]),
    );
    assertEquals(
      asked.map((call) => call.domain),
      Object.values(PROVIDER_DOMAINS),
    );
    assertEquals(
      asked.every((call) => call.key === "key"),
      true,
    );
    const edge = writes.find(
      (row) => row["provider_id"] === "sports-blood-tests",
    );
    assertEquals(
      [
        edge?.["rating"],
        edge?.["review_count"],
        edge?.["last_status"],
        edge?.["source_url"],
      ],
      [
        4.5,
        2819,
        "ok",
        "https://uk.trustpilot.com/review/www.sportsbloodtests.co.uk",
      ],
    );
    assertEquals(edge?.["checked_at"], edge?.["last_attempt_at"]);
  },
);

Deno.test(
  "a provider that is not listed keeps no invented score and is not a failure",
  async () => {
    const { status, body, writes } = await refresh({
      answer: (domain) =>
        domain === "clinilabs.co.uk"
          ? Response.json({ message: "Not found" }, { status: 404 })
          : domain === "lolahealth.com"
            ? Response.json(unit(domain, 0, 0))
            : Response.json(unit(domain)),
    });
    assertEquals(
      [status, body["checked"], body["unrated"]],
      [200, 7, ["lola-health", "clinilabs"]],
    );
    const row = writes.find((write) => write["provider_id"] === "clinilabs");
    assertEquals(
      [row?.["last_status"], "rating" in row!, "checked_at" in row!],
      ["not_listed", false, false],
    );
  },
);

Deno.test("a refused key stops at once and is an error", async () => {
  const { status, body, asked } = await refresh({
    answer: () => Response.json({}, { status: 401 }),
  });
  assertEquals([status, asked.length], [502, 1]);
  assertEquals(
    body["error"],
    "Ratings were not fully refreshed. Trustpilot refused the API key (HTTP 401).",
  );
});

Deno.test(
  "a provider that cannot be read is tried again, then named; its old score stays",
  async () => {
    const { status, body, writes, asked } = await refresh({
      answer: (domain) =>
        domain === "randoxhealth.com"
          ? new Response("busy", { status: 503 })
          : Response.json(unit(domain)),
    });
    assertEquals([status, asked.length], [502, 10]);
    assertEquals(
      body["error"],
      "Ratings were not fully refreshed. randox: Trustpilot answered HTTP 503.",
    );
    const row = writes.find((write) => write["provider_id"] === "randox");
    assertEquals(
      [row?.["last_status"], "rating" in row!],
      ["unreadable", false],
    );
  },
);

Deno.test(
  "only the scheduled call and an admin with two-step sign-in may run it",
  async () => {
    // An allowed caller gets as far as the missing key, which is a 503.
    assertEquals(
      (await refresh({ key: null, token: userToken("aal2") })).status,
      503,
    );
    const cases: Array<[string, Caller, number]> = [
      ["", {}, 401],
      [userToken("aal1"), {}, 403],
      [userToken("aal2"), { isAdmin: false }, 403],
    ];
    for (const [token, caller, status] of cases) {
      const result = await refresh({ token, caller });
      assertEquals(
        [result.status, result.asked, result.writes],
        [status, [], []],
      );
    }
  },
);

Deno.test(
  "a score is taken only for the business asked about, and only in range",
  () => {
    assertEquals(
      readBusinessUnit(unit("medichecks.com"), "www.medichecks.com").state,
      "rated",
    );
    for (const body of [
      unit("other.com"),
      { ...unit("a.com"), score: null },
      { ...unit("a.com"), numberOfReviews: {} },
      unit("a.com", 7),
      unit("a.com", 4.5, 1.5),
      null,
      "x",
    ])
      assertEquals(readBusinessUnit(body, "a.com").state, "unreadable");
  },
);
