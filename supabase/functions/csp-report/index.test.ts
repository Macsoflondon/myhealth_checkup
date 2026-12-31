// What the report sink stores, counts and refuses. Needs no network: every
// request is answered here.
import { assertEquals, assertMatch } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

Deno.env.set("SUPABASE_URL", "https://database.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
const handler = await captureHandler(() => import("./index.ts"));

const REPORT = JSON.stringify({
  "csp-report": {
    "violated-directive": "img-src",
    "blocked-uri": "https://images.example/a.png",
    "document-uri": "https://myhealthcheckup.co.uk/compare",
  },
});

interface Options {
  body?: BodyInit;
  headers?: Record<string, string>;
  /** The table refuses the rows. */
  tableDown?: boolean;
}

async function post(
  /** "all over": this network is within its limit, all together are not. */
  limiter: "within" | "over" | "all over" | "down",
  { body = REPORT, headers = {}, tableDown = false }: Options = {},
) {
  const seen: Array<{ path: string; body: string }> = [];
  const original = globalThis.fetch;
  const quiet = console.error;
  console.error = () => {};
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const sent =
      typeof init?.body === "string"
        ? init.body
        : input instanceof Request
          ? await input.clone().text()
          : "";
    seen.push({ path: url.pathname, body: sent });
    if (url.pathname.endsWith("/rpc/rate_limit_add"))
      return limiter === "down"
        ? Response.json({ message: "down" }, { status: 500 })
        : Response.json(
            limiter === "within" ||
              (limiter === "all over" &&
                JSON.parse(sent).p_endpoint === "csp-report"),
          );
    if (url.pathname.endsWith("/csp_reports") && tableDown)
      return Response.json({ message: "disk full" }, { status: 500 });
    return new Response(null, { status: 201 });
  };
  try {
    const response = await handler(
      new Request("https://functions.test/csp-report", {
        method: "POST",
        headers: {
          "content-type": "application/csp-report",
          "cf-connecting-ip": "203.0.113.7",
          "x-forwarded-for": "203.0.113.7",
          "user-agent": "Mozilla/5.0 (someone@example.com)",
          ...headers,
        },
        body,
      }),
    );
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const sentTo = (path: string) =>
      seen
        .filter((call) => call.path.endsWith(path))
        .map((call) => JSON.parse(call.body));
    return {
      status: response.status,
      seen,
      stored: sentTo("/csp_reports").flat(),
      counted: sentTo("/rpc/rate_limit_add"),
      log: sentTo("/edge_function_logs"),
    };
  } finally {
    globalThis.fetch = original;
    console.error = quiet;
  }
}

Deno.test("a report is stored with no address and no email", async () => {
  const { status, seen, stored, counted } = await post("within");
  assertEquals([status, stored.length, counted.length], [204, 1, 2]);
  assertEquals(
    [counted[0].p_endpoint, counted[0].p_limit, counted[0].p_window_seconds],
    ["csp-report", 200, 3600],
  );
  // One keyed hash names the network, for the limit and in the row.
  assertMatch(counted[0].p_client_key, /^[0-9a-f]{64}$/);
  assertEquals(stored[0].ip_address, counted[0].p_client_key);
  // The browser's name is kept nowhere: nothing reads it.
  assertEquals(stored[0].user_agent, null);
  assertEquals(
    seen.some((call) => call.body.includes("Mozilla")),
    false,
  );
  assertEquals(
    seen.some((call) => call.body.includes("203.0.113.7")),
    false,
  );
});

Deno.test("the limit counts rows, not requests", async () => {
  const many = (n: number) =>
    JSON.stringify(
      Array.from({ length: n }, () => ({
        type: "csp-violation",
        body: { effectiveDirective: "img-src" },
      })),
    );
  for (const [sent, kept] of [
    [1, 1],
    [7, 7],
    [40, 20],
  ] as const) {
    const { stored, counted } = await post("within", { body: many(sent) });
    assertEquals([stored.length, counted[0].p_amount], [kept, kept]);
  }
  // Nothing to store still counts, so empty posts cannot come for free.
  const empty = await post("within", { body: "[]" });
  assertEquals(
    [empty.status, empty.stored.length, empty.counted[0].p_amount],
    [204, 0, 1],
  );
});

Deno.test(
  "a caller over the limit is refused and nothing is stored",
  async () => {
    const { status, stored, counted } = await post("over");
    // The shared limit is not touched: one caller cannot use it up.
    assertEquals([status, stored, counted.length], [429, [], 1]);
  },
);

Deno.test(
  "a failed write is a 500 and a failure in the call log, never a quiet 204",
  async () => {
    const table = await post("within", { tableDown: true });
    assertEquals(table.status, 500);
    assertEquals(
      [table.log[0].status, table.log[0].http_status],
      ["error", 500],
    );
    // With no limit in force nothing is stored.
    const counter = await post("down");
    assertEquals([counter.status, counter.stored], [500, []]);
    assertEquals(counter.log[0].status, "error");
  },
);

Deno.test("a body over 16 KB is refused, stated or not", async () => {
  // Stated: refused before a byte is read.
  let read = false;
  const unread = new ReadableStream(
    {
      pull(controller) {
        read = true;
        controller.enqueue(new Uint8Array(10));
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const stated = await post("within", {
    body: unread,
    headers: { "content-length": "16385" },
  });
  assertEquals([stated.status, read, stated.counted], [413, false, []]);

  // Not stated: dropped once it passes the limit, not read to its end.
  let chunks = 0;
  const endless = new ReadableStream({
    pull(controller) {
      chunks++;
      controller.enqueue(new Uint8Array(4096));
    },
  });
  assertEquals((await post("within", { body: endless })).status, 413);
  assertEquals(chunks < 10, true);

  // Measured in bytes: 6,000 characters of three bytes each are too long.
  const wide = JSON.stringify({ x: "€".repeat(6000) });
  assertEquals((await post("within", { body: wide })).status, 413);
});

Deno.test("all networks together have a limit of their own", async () => {
  const within = await post("within");
  assertEquals(
    [
      within.counted[1].p_endpoint,
      within.counted[1].p_client_key,
      within.counted[1].p_limit,
      within.counted[1].p_amount,
    ],
    ["csp-report-all", "all-callers", 2000, 1],
  );
  const over = await post("all over");
  assertEquals([over.status, over.stored], [429, []]);
});
