// The report sink's limiter. Needs no network: every request is answered here.
import { assertEquals } from "jsr:@std/assert@1.0.19";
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

async function post(limiter: "within" | "over" | "down") {
  const seen: Array<{ path: string; body: string }> = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body =
      typeof init?.body === "string"
        ? init.body
        : input instanceof Request
          ? await input.clone().text()
          : "";
    seen.push({ path: url.pathname, body });
    if (url.pathname.endsWith("/rpc/rate_limit_hit"))
      return limiter === "down"
        ? Response.json({ message: "down" }, { status: 500 })
        : Response.json(limiter === "within");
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
        },
        body: REPORT,
      }),
    );
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { status: response.status, seen };
  } finally {
    globalThis.fetch = original;
  }
}

const stored = (seen: Array<{ path: string }>) =>
  seen.filter((call) => call.path.endsWith("/csp_reports")).length;

Deno.test(
  "a report within the limit is stored, and the limiter is given no address",
  async () => {
    const { status, seen } = await post("within");
    assertEquals(status < 300, true);
    assertEquals(stored(seen), 1);
    // The limiter is the shared counter, keyed by a hash.
    const counted = seen.find((call) =>
      call.path.endsWith("/rpc/rate_limit_hit"),
    );
    assertEquals(JSON.parse(counted!.body).p_endpoint, "csp-report");
    assertEquals(
      seen.some((call) => call.path.endsWith("/api_rate_limits")),
      false,
    );
    assertEquals(counted!.body.includes("203.0.113.7"), false);
  },
);

Deno.test(
  "a caller over the limit is refused and nothing is stored",
  async () => {
    const { status, seen } = await post("over");
    assertEquals(status, 429);
    assertEquals(stored(seen), 0);
  },
);

Deno.test("a counter that cannot be read lets the report through", async () => {
  const { status, seen } = await post("down");
  assertEquals(status < 300, true);
  assertEquals(stored(seen), 1);
});
