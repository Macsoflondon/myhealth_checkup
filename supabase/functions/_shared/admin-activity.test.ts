// Work an admin starts by hand leaves one change log row, written by the
// function that did it: who asked, and how it really ended.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "./testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  USER_ID,
  userToken,
  withFakeSupabase,
} from "./testing/admin-scenarios.ts";
import { recordedRun } from "./admin-activity.ts";
import { runFailure } from "./admin-runs.ts";

type Row = Record<string, unknown>;
type Respond = (url: URL, method: string) => Response | null;

const RUNS = [
  "check-leaked-password-protection",
  "scrape-and-verify",
  "scrape-popular-tests",
  "admin-recovery",
  "gsc-resubmit-sitemap",
  "scraper-health-check",
] as const;
const handlers = new Map<
  string,
  (req: Request) => Response | Promise<Response>
>();
for (const name of RUNS)
  handlers.set(name, await captureHandler(() => import(`../${name}/index.ts`)));

const TARGET = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "locked-out@example.test",
};

async function press(
  name: (typeof RUNS)[number],
  token: string,
  options: { caller?: Caller; respond?: Respond; logFails?: boolean } = {},
) {
  const rows: Row[] = [];
  const tasks: Promise<unknown>[] = [];
  let status = 0;
  Object.defineProperty(globalThis, "EdgeRuntime", {
    configurable: true,
    value: { waitUntil: (task: Promise<unknown>) => tasks.push(task) },
  });
  try {
    await withFakeSupabase(
      options.caller ?? {},
      async () => {
        const fake = globalThis.fetch;
        globalThis.fetch = async (input, init) => {
          const request = new Request(input, init);
          if (new URL(request.url).pathname.endsWith("/admin_activity_log")) {
            rows.push((await request.json()) as Row);
            return options.logFails
              ? Response.json({ message: "down" }, { status: 500 })
              : new Response(null, { status: 201 });
          }
          return await fake(input, init);
        };
        const response = await handlers.get(name)!(
          new Request(`https://test.local/${name}`, {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body:
              name === "admin-recovery"
                ? JSON.stringify({ action: "issue", email: TARGET.email })
                : "{}",
          }),
        );
        status = response.status;
        await response.body?.cancel();
        await Promise.all(tasks);
      },
      {
        RESEND_API_KEY: "key-for-tests",
        LOVABLE_API_KEY: "a",
        GOOGLE_SEARCH_CONSOLE_API_KEY: "b",
        FIRECRAWL_API_KEY: null,
      },
      (url, method) => {
        const own = options.respond?.(url, method);
        if (own) return own;
        if (url.pathname.endsWith("/auth/v1/admin/users"))
          return name === "admin-recovery"
            ? Response.json({ users: [TARGET] })
            : name === "check-leaked-password-protection"
              ? Response.json(
                  {
                    code: 422,
                    error_code: "weak_password",
                    msg: "weak",
                    weak_password: { reasons: ["pwned"] },
                  },
                  { status: 422 },
                )
              : Response.json({}, { status: 401 });
        if (url.hostname === "api.resend.com")
          return Response.json({ id: "mail" });
        if (url.hostname === "connector-gateway.lovable.dev")
          return method === "PUT"
            ? new Response(null, { status: 204 })
            : Response.json({});
        if (url.pathname.endsWith("/rpc/rate_limit_hit"))
          return Response.json(true);
        if (url.pathname.endsWith("/scrape_run_log") && method === "POST")
          return Response.json({ id: "new-run" });
        return null;
      },
    );
  } finally {
    Reflect.deleteProperty(globalThis, "EdgeRuntime");
  }
  return { status, rows };
}

const ADMIN = userToken("aal2");
const row = (
  action: string,
  resource_type: string,
  resource_name: string,
  failure: string | null = null,
): Row => ({
  admin_user_id: USER_ID,
  action,
  resource_type,
  resource_name,
  success: failure === null,
  error_message: failure,
});

const WORKED: [(typeof RUNS)[number], number, Row][] = [
  [
    "check-leaked-password-protection",
    200,
    row("leaked_password_tested", "edge_function", "Sign-in service"),
  ],
  [
    "scrape-and-verify",
    202,
    row("link_check_started", "edge_function", "Every listed test"),
  ],
  [
    "admin-recovery",
    200,
    row("recovery_token_sent", "admin_account", "Another admin's account"),
  ],
  [
    "gsc-resubmit-sitemap",
    200,
    row("sitemap_sent", "edge_function", "Google Search Console"),
  ],
  [
    "scraper-health-check",
    200,
    row("test_counts_checked", "edge_function", "Every provider"),
  ],
  [
    "scrape-popular-tests",
    500,
    row(
      "popular_tests_refreshed",
      "edge_function",
      "Medichecks, Goodbody Clinic and Lola Health",
      "The key for Firecrawl, the service that opens the pages, is not set in the edge function secrets.",
    ),
  ],
];

for (const [name, status, expected] of WORKED)
  Deno.test(`${name}: an admin's press leaves one row`, async () => {
    const result = await press(name, ADMIN);
    assertEquals([result.status, result.rows], [status, [expected]]);
  });

Deno.test("no row holds the address a token was for", async () => {
  const { rows } = await press("admin-recovery", ADMIN);
  assertEquals(JSON.stringify(rows).includes(TARGET.email), false);
});

for (const name of RUNS)
  Deno.test(`${name}: a refused caller leaves no row`, async () => {
    for (const [token, caller] of [
      ["", {}],
      [ADMIN, { isAdmin: false }],
      [userToken("aal1"), {}],
    ] as [string, Caller][]) {
      // has_role itself needs the second step, so the fake answers false.
      const refused =
        name === "check-leaked-password-protection"
          ? { isAdmin: false }
          : caller;
      const result = await press(name, token, { caller: refused });
      assertEquals([result.status >= 400, result.rows], [true, []]);
    }
  });

for (const name of [
  "scrape-and-verify",
  "scrape-popular-tests",
  "gsc-resubmit-sitemap",
  "scraper-health-check",
] as const)
  Deno.test(`${name}: the schedule leaves no row`, async () => {
    assertEquals((await press(name, SERVICE_KEY)).rows, []);
  });

Deno.test(
  "a link check that joined another is not one that started",
  async () => {
    const { status, rows } = await press("scrape-and-verify", ADMIN, {
      respond: (url, method) =>
        url.pathname.endsWith("/scrape_run_log") && method === "GET"
          ? Response.json([{ id: "first" }])
          : null,
    });
    assertEquals(
      [status, rows[0]?.["success"], rows[0]?.["error_message"]],
      [202, false, "A check was already running, so no new one started."],
    );
  },
);

Deno.test("a sitemap Google refused is recorded as refused", async () => {
  const { rows } = await press("gsc-resubmit-sitemap", ADMIN, {
    respond: (url, method) =>
      method === "PUT" && url.hostname === "connector-gateway.lovable.dev"
        ? new Response("no", { status: 403 })
        : null,
  });
  assertEquals(
    [rows.length, rows[0]?.["success"], rows[0]?.["error_message"]],
    [1, false, "Google did not take the sitemap (HTTP 403)."],
  );
});

Deno.test("a row that cannot be written changes no answer", async () => {
  const result = await press("gsc-resubmit-sitemap", ADMIN, { logFails: true });
  assertEquals([result.status, result.rows.length], [200, 1]);
});

Deno.test(
  "work that throws leaves a row in our words, and still throws",
  async () => {
    const rows: Row[] = [];
    await withFakeSupabase({}, async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        rows.push((await new Request(input, init).json()) as Row);
        return new Response(null, { status: 201 });
      };
      let thrown = "";
      await recordedRun("sitemap_sent", USER_ID, () =>
        Promise.reject(new Error("relation secret_table")),
      ).catch((error: Error) => (thrown = error.message));
      globalThis.fetch = fake;
      assertEquals(thrown, "relation secret_table");
    });
    assertEquals(
      rows.map((r) => r["error_message"]),
      ["It stopped with a fault of ours."],
    );
  },
);

Deno.test("an answer is read for what it says", () => {
  assertEquals(
    runFailure("leaked_password_tested", true, {
      status: "unknown",
      detail: "Not seen.",
    }),
    "Not seen.",
  );
  assertEquals(
    runFailure("leaked_password_tested", true, { status: "disabled" }),
    null,
  );
  for (const body of [null, "text", [], {}, { error: "" }])
    assertEquals(
      runFailure("sitemap_sent", false, body),
      "It stopped and gave no reason.",
    );
  assertEquals(
    runFailure("sitemap_sent", false, { error: "x".repeat(900) })?.length,
    500,
  );
});
