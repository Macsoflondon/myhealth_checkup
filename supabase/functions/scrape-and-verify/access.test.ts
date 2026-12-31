// Who may start a link check, what they are told, and Lola's links end to end.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));

interface Site {
  tests?: Array<Record<string, unknown>>;
  running?: string;
  page?: (url: URL, method: string) => Response;
}

async function press(
  token: string,
  caller: Caller = {},
  site: Site = {},
  query = "",
) {
  const tasks: Promise<unknown>[] = [];
  Object.defineProperty(globalThis, "EdgeRuntime", {
    configurable: true,
    value: { waitUntil: (task: Promise<unknown>) => tasks.push(task) },
  });
  const saved: Array<{ id: string; ok: unknown }> = [];
  const logs: Array<Record<string, unknown>> = [];
  const alerts: Array<Record<string, unknown>> = [];
  const pages: Array<{ url: string; at: number }> = [];
  let answer: { status: number; body: Record<string, unknown> } | undefined;
  try {
    await withFakeSupabase(
      caller,
      async () => {
        const fake = globalThis.fetch;
        globalThis.fetch = async (input, init) => {
          const request = new Request(input, init);
          const url = new URL(request.url);
          if (url.hostname !== "database.test") {
            pages.push({ url: url.href, at: Date.now() });
            return site.page?.(url, request.method) ?? new Response("");
          }
          const body = ["POST", "PATCH"].includes(request.method)
            ? ((await request.json().catch(() => null)) as Record<
                string,
                unknown
              > | null)
            : null;
          if (url.pathname.endsWith("/provider_tests") && body)
            saved.push({
              id: String(url.searchParams.get("id")),
              ok: body["url_verified"],
            });
          if (url.pathname.endsWith("/scrape_run_log") && body) logs.push(body);
          if (url.pathname.endsWith("/scraper_alerts") && body)
            alerts.push(body);
          return await fake(input, init);
        };
        const response = await handler(
          new Request(`https://test.local/scrape-and-verify${query}`, {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }),
        );
        answer = { status: response.status, body: await response.json() };
        await Promise.all(tasks);
      },
      {},
      (url, method) => {
        if (url.pathname.endsWith("/auth/v1/admin/users"))
          return Response.json({}, { status: 401 });
        if (url.pathname.endsWith("/scrape_run_log") && method === "GET")
          return Response.json(site.running ? [{ id: site.running }] : []);
        if (url.pathname.endsWith("/scrape_run_log") && method === "POST")
          return Response.json({ id: "new-run" });
        if (url.pathname.endsWith("/provider_tests") && method === "GET")
          return Response.json(site.tests ?? []);
        return null;
      },
    );
  } finally {
    Reflect.deleteProperty(globalThis, "EdgeRuntime");
  }
  return { ...answer!, saved, logs, alerts, pages };
}

const lola = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `t${i}`,
    provider_id: "lola-health",
    test_name: `Test ${i}`,
    url: `https://lolahealth.com/products/test-${i}`,
    url_verified_at: null,
  }));

Deno.test(
  "the button works for an active admin with two-step sign-in, and nobody else",
  async () => {
    const started = {
      started: true,
      already_running: false,
      run_id: "new-run",
    };
    const admin = await press(userToken("aal2"));
    assertEquals([admin.status, admin.body], [202, started]);
    const scheduled = await press(SERVICE_KEY, { isAdmin: false });
    assertEquals([scheduled.status, scheduled.body], [202, started]);

    const refused: Array<[string, Caller, number]> = [
      ["", {}, 401],
      ["nonsense", { isAdmin: false }, 403],
      [userToken("aal1"), {}, 403],
      [userToken("aal2"), { isAdmin: false }, 403],
      [userToken("aal2"), { status: "suspended" }, 403],
      [userToken("aal2"), { profileLookupFails: true }, 503],
    ];
    for (const [token, caller, status] of refused) {
      const result = await press(token, caller);
      assertEquals([result.status, result.logs], [status, []]);
    }
  },
);

Deno.test("a second press joins the run at work", async () => {
  const result = await press(userToken("aal2"), {}, { running: "first-run" });
  assertEquals(
    [result.status, result.body],
    [202, { started: true, already_running: true, run_id: "first-run" }],
  );
  assertEquals([result.logs, result.pages], [[], []]);
});

Deno.test("only a provider id is accepted as provider", async () => {
  const result = await press(SERVICE_KEY, {}, {}, "?provider=a%27%20or%201");
  assertEquals([result.status, result.logs], [400, []]);
  const one = await press(SERVICE_KEY, {}, {}, "?provider=randox");
  assertEquals(
    (one.logs[0]?.["details"] as Record<string, unknown>)["scope"],
    "randox",
  );
});

Deno.test(
  "Lola's pages are asked one by one, 1.5 seconds apart, and never its old feed",
  async () => {
    const result = await press(
      SERVICE_KEY,
      {},
      {
        tests: lola(3),
        page: (url) =>
          new Response(null, {
            status: url.pathname.endsWith("test-1") ? 404 : 200,
          }),
      },
    );
    assertEquals(
      [...new Set(result.pages.map((page) => new URL(page.url).pathname))],
      ["/products/test-0", "/products/test-1", "/products/test-2"],
    );
    const starts = result.pages.map((page) => page.at);
    assertEquals(starts[1]! - starts[0]! >= 1400, true);
    assertEquals(
      result.saved.sort((a, b) => a.id.localeCompare(b.id)),
      [
        { id: "eq.t0", ok: true },
        { id: "eq.t1", ok: false },
        { id: "eq.t2", ok: true },
      ],
    );
    assertEquals(
      result.alerts.map((alert) => alert["message"]),
      ["URL check failed (the page was not found) for Test 1"],
    );
    const last = result.logs.at(-1);
    assertEquals(
      [last?.["status"], last?.["verification_failures"]],
      ["completed", 1],
    );
  },
);

Deno.test(
  "a site that moved keeps its booking buttons and is reported",
  async () => {
    // 11/12/2026: every link of a provider that had moved was marked broken.
    const tests = lola(6).map((test, i) => ({
      ...test,
      provider_id: "medical-diagnosis",
      url: `https://www.medical-diagnosis.co.uk/exam/${i}/`,
    }));
    const result = await press(
      SERVICE_KEY,
      {},
      {
        tests,
        page: () => new Response(null, { status: 404 }),
      },
    );
    assertEquals([result.saved, result.alerts], [[], []]);
    const last = result.logs.at(-1);
    assertEquals(last?.["status"], "failed");
    assertEquals(
      (last?.["details"] as Record<string, unknown>)["problem"],
      "None of the 6 links to Medical Diagnosis could be checked: 6 looked broken at once, so none was marked. The site may have moved.",
    );
  },
);
