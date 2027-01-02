import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { googleMessage, sitemapStatus } from "./sitemap-status.ts";

const handler = await captureHandler(() => import("./index.ts"));
const RESOURCE = {
  path: "https://myhealthcheckup.co.uk/sitemap.xml",
  lastSubmitted: "2026-12-29T06:00:02.000Z",
  isPending: false,
  lastDownloaded: "2026-12-28T21:10:00.000Z",
  warnings: "0",
  errors: "1",
  contents: [{ type: "web", submitted: "1012", indexed: "0" }],
};

// The audit log keeps one database client, and with it the first fake fetch, so
// what it writes is collected here for every call.
const audit: string[] = [];
/** Whether the limiter counts this network's refusal as its first in the hour. */
let firstRefusal = true;

async function submit(
  token: string,
  options: {
    caller?: Caller;
    put?: () => Response;
    get?: () => Response;
    keys?: Record<string, string | null>;
    /** This network's refusal was already logged in the last hour. */
    alreadyRefused?: boolean;
  } = {},
) {
  const calls: string[] = [];
  firstRefusal = !options.alreadyRefused;
  const auditedBefore = audit.length;
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    options.caller ?? {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url.includes("/protected_call_log"))
          audit.push(JSON.parse(String(init?.body)).status);
        return await fake(input, init);
      };
      const response = await handler(
        new Request("https://test.local/gsc-resubmit-sitemap", {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    options.keys ?? {
      LOVABLE_API_KEY: "a",
      GOOGLE_SEARCH_CONSOLE_API_KEY: "b",
    },
    (url, method) => {
      if (url.pathname.endsWith("/rpc/rate_limit_hit"))
        return Response.json(firstRefusal);
      if (url.pathname.endsWith("/auth/v1/admin/users"))
        return Response.json({}, { status: 401 });
      if (url.hostname !== "connector-gateway.lovable.dev") return null;
      calls.push(`${method} ${decodeURIComponent(url.pathname)}`);
      return method === "PUT"
        ? (options.put?.() ?? new Response(null, { status: 204 }))
        : (options.get?.() ?? Response.json(RESOURCE));
    },
  );
  return { ...result!, calls, audited: audit.slice(auditedBefore) };
}

Deno.test(
  "the button and the scheduled call hand the sitemap to the apex property",
  async () => {
    const path =
      "/google_search_console/webmasters/v3/sites/https://myhealthcheckup.co.uk//sitemaps/https://myhealthcheckup.co.uk/sitemap.xml";
    for (const token of [userToken("aal2"), SERVICE_KEY]) {
      const result = await submit(token);
      assertEquals([result.status, result.body["ok"]], [200, true]);
      assertEquals(result.body["property"], "https://myhealthcheckup.co.uk/");
      assertEquals(result.calls, [`PUT ${path}`, `GET ${path}`]);
      assertEquals(result.body["google"], {
        last_submitted: "2026-12-29T06:00:02.000Z",
        last_downloaded: "2026-12-28T21:10:00.000Z",
        pending: false,
        urls: 1012,
        errors: 1,
        warnings: 0,
      });
      assertEquals(result.audited, ["allowed"]);
    }
  },
);

Deno.test("nobody else may, and the refusal is logged", async () => {
  const cases: Array<[string, Caller, number]> = [
    ["", {}, 401],
    [userToken("aal1"), {}, 403],
    [userToken("aal2"), { isAdmin: false }, 403],
    [userToken("aal2"), { status: "suspended" }, 403],
    [userToken("aal2"), { profileLookupFails: true }, 503],
  ];
  for (const [token, caller, status] of cases) {
    const result = await submit(token, { caller });
    assertEquals(
      [result.status, result.calls, result.audited],
      [status, [], ["denied"]],
    );
  }
});

Deno.test(
  "a second refusal in the hour is answered and not logged",
  async () => {
    const result = await submit("", { alreadyRefused: true });
    assertEquals([result.status, result.audited], [401, []]);
    // An accepted call is always logged.
    const accepted = await submit(SERVICE_KEY, { alreadyRefused: true });
    assertEquals([accepted.status, accepted.audited], [200, ["allowed"]]);
  },
);

Deno.test(
  "a refusal by Google is an error with Google's own sentence",
  async () => {
    const result = await submit(SERVICE_KEY, {
      put: () =>
        Response.json(
          {
            error: {
              code: 403,
              message: "User does not have sufficient permission for site",
            },
          },
          { status: 403 },
        ),
    });
    assertEquals(
      [result.status, result.body],
      [
        502,
        {
          ok: false,
          error:
            "Google did not take the sitemap (HTTP 403: User does not have sufficient permission for site).",
          status: 403,
        },
      ],
    );
    const lost = await submit(SERVICE_KEY, {
      put: () => {
        throw new TypeError("connection reset");
      },
    });
    assertEquals(
      [lost.status, lost.body["error"]],
      [502, "Google could not be reached."],
    );
  },
);

Deno.test(
  "an unreadable status does not turn a submitted sitemap into a failure",
  async () => {
    for (const get of [
      () => new Response("busy", { status: 503 }),
      () => new Response("not json"),
      () => Response.json({}),
    ]) {
      const result = await submit(SERVICE_KEY, { get });
      assertEquals(
        [result.status, result.body["ok"], result.body["google"]],
        [200, true, null],
      );
    }
  },
);

Deno.test("a missing key is named, never shown", async () => {
  const result = await submit(SERVICE_KEY, {
    keys: {
      LOVABLE_API_KEY: "secret-value",
      GOOGLE_SEARCH_CONSOLE_API_KEY: null,
    },
  });
  assertEquals(
    [result.status, result.body["error"]],
    [
      500,
      "Search Console is not connected: GOOGLE_SEARCH_CONSOLE_API_KEY is not set.",
    ],
  );
  assertEquals(JSON.stringify(result.body).includes("secret-value"), false);
});

Deno.test("odd answers are read as unknown, not as zero", () => {
  assertEquals(sitemapStatus({ path: "x" }), {
    last_submitted: null,
    last_downloaded: null,
    pending: null,
    urls: null,
    errors: null,
    warnings: null,
  });
  assertEquals(sitemapStatus([]), null);
  assertEquals(googleMessage("<html>"), null);
  assertEquals(googleMessage('{"error":"text"}'), null);
});
