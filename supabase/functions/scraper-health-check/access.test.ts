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

/** A provider that fell from 100 tests to 40, and what the run wrote for it. */
const drop = async (
  open: unknown[],
  alertStatus = 200,
): Promise<{ status: number; writes: string[] }> => {
  let status = 0;
  const writes: string[] = [];
  await withFakeSupabase(
    {},
    async () => {
      const response = await handler(
        new Request("https://test.local/scraper-health-check", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
          body: "{}",
        }),
      );
      status = response.status;
      await response.body?.cancel();
    },
    {},
    (url, method) => {
      const table = url.pathname.split("/").pop();
      if (method !== "GET" && method !== "HEAD") {
        if (table !== "scraping_jobs" && table !== "scraper_alerts")
          return null;
        writes.push(`${method} ${table} ${url.search}`.trim());
        return table === "scraper_alerts" && alertStatus !== 200
          ? Response.json({ message: "down" }, { status: alertStatus })
          : new Response(null, { status: 204 });
      }
      if (table === "scraping_jobs")
        return Response.json([
          {
            provider_id: "randox",
            // Only the retired scrapers wrote this. It raises nothing now.
            status: "failed",
            expected_min_tests: 10,
            last_test_count: 100,
          },
        ]);
      if (table === "scrape_runs")
        return Response.json([{ provider_id: "randox" }]);
      if (table === "scraper_alerts") return Response.json(open);
      if (table === "provider_tests")
        return new Response(null, { headers: { "content-range": "0-0/40" } });
      return null;
    },
  );
  return { status, writes };
};

Deno.test(
  "scraper-health-check: a drop is stored as an alert, then the count moves on",
  async () => {
    assertEquals(await drop([]), {
      status: 200,
      writes: [
        "POST scraper_alerts",
        "PATCH scraping_jobs ?provider_id=eq.randox",
      ],
    });
  },
);

Deno.test(
  "scraper-health-check: a new drop updates the alert that is still open",
  async () => {
    const open = [
      { id: "old", provider_id: "randox", alert_type: "sudden_drop" },
    ];
    assertEquals((await drop(open)).writes, [
      "PATCH scraper_alerts ?id=eq.old",
      "PATCH scraping_jobs ?provider_id=eq.randox",
    ]);
  },
);

Deno.test(
  "scraper-health-check: the count stays when the alert could not be stored",
  async () => {
    assertEquals(await drop([], 500), {
      status: 500,
      writes: ["POST scraper_alerts"],
    });
  },
);

/** Answers a read of `rows` the way the REST service does: 1,000 at most. */
const cut = (url: URL, rows: unknown[]) => {
  const from = Number(url.searchParams.get("offset") ?? 0);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000);
  return Response.json(rows.slice(from, from + limit));
};

/** One provider with 40 tests, `runs` runs of another before its own run. */
const longRead = async (runs: number, open: unknown[], fails = "") => {
  const writes: string[] = [];
  let answer: { status: number; alerts_raised?: number } = { status: 0 };
  await withFakeSupabase(
    {},
    async () => {
      const response = await handler(
        new Request("https://test.local/scraper-health-check", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
          body: "{}",
        }),
      );
      answer = { ...(await response.json()), status: response.status };
    },
    {},
    (url, method) => {
      const table = url.pathname.split("/").pop() ?? "";
      if (method !== "GET" && method !== "HEAD") {
        if (table === "edge_function_logs") return null;
        writes.push(`${method} ${table}${url.search}`);
        return new Response(null, { status: 204 });
      }
      if (table === fails && url.searchParams.get("offset") === "1000")
        return Response.json({ message: "down" }, { status: 500 });
      if (table === "scraping_jobs")
        return Response.json([
          { provider_id: "randox", expected_min_tests: 50 },
        ]);
      if (table === "scrape_runs")
        return cut(url, [
          ...Array(runs).fill({ provider_id: "medichecks" }),
          { provider_id: "randox" },
        ]);
      if (table === "scraper_alerts") return cut(url, open);
      if (table === "provider_tests")
        return new Response(null, { headers: { "content-range": "0-0/40" } });
      return null;
    },
  );
  return { ...answer, writes };
};
const openAlerts = (others: number) => [
  ...Array.from({ length: others }, (_, i) => ({
    id: `other-${i}`,
    provider_id: "medichecks",
    alert_type: "no_data",
  })),
  { id: "mine", provider_id: "randox", alert_type: "below_floor" },
];

for (const others of [0, 999, 1_000, 2_500])
  Deno.test(
    `scraper-health-check: a run and an open alert behind ${others} others are found`,
    async () => {
      const { status, alerts_raised, writes } = await longRead(
        others,
        openAlerts(others),
      );
      // One alert, below its floor. None says the sync saw no products.
      assertEquals([status, alerts_raised], [200, 1]);
      assertEquals(writes, [
        "PATCH scraper_alerts?id=eq.mine",
        "PATCH scraping_jobs?provider_id=eq.randox",
      ]);
    },
  );

for (const table of ["scrape_runs", "scraper_alerts"])
  Deno.test(
    `scraper-health-check: a failed second page of ${table} fails the run and writes nothing`,
    async () => {
      const result = await longRead(1_500, openAlerts(1_500), table);
      assertEquals([result.status, result.writes], [500, []]);
    },
  );
