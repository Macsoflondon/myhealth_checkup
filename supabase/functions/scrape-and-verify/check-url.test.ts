import { assertEquals } from "jsr:@std/assert@1.0.19";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import { checkUrl, classifyResponse } from "./check-url.ts";
import { readShopifyCatalogue } from "./shopify-catalogue.ts";

const PRODUCT = "https://shop.test/products/iron";
const respond = (status: number, finalUrl = PRODUCT) => {
  const response = new Response(null, { status });
  Object.defineProperty(response, "url", { value: finalUrl });
  return response;
};

Deno.test("only 404, 410 and product redirects are broken", () => {
  for (const status of [404, 410]) {
    const result = classifyResponse(PRODUCT, status, PRODUCT, false);
    assertEquals([result.ok, result.inconclusive ?? false], [false, false]);
  }
  const redirected = classifyResponse(
    PRODUCT,
    200,
    "https://shop.test/",
    false,
  );
  assertEquals(
    [redirected.ok, redirected.inconclusive ?? false, redirected.issue],
    [false, false, "redirected to homepage"],
  );
  assertEquals(classifyResponse(PRODUCT, 200, PRODUCT, false).ok, true);
});

Deno.test("HTTP 500 to 599 and bot blocks are inconclusive", () => {
  for (const status of [500, 502, 503, 504, 599, 403, 400, 401]) {
    const result = classifyResponse(PRODUCT, status, PRODUCT, false);
    assertEquals(
      [result.ok, result.inconclusive, result.rateLimited ?? false],
      [false, true, false],
      String(status),
    );
  }
  assertEquals(classifyResponse(PRODUCT, 429, PRODUCT, true).rateLimited, true);
});

Deno.test("timeouts and network errors are inconclusive", async () => {
  const timeout = await checkUrl(PRODUCT, () =>
    Promise.reject(new DOMException("signal timed out", "TimeoutError")),
  );
  assertEquals([timeout.ok, timeout.inconclusive], [false, true]);
  const network = await checkUrl(PRODUCT, () =>
    Promise.reject(new TypeError("connection refused")),
  );
  assertEquals([network.ok, network.inconclusive], [false, true]);
});

Deno.test(
  "a 503 on HEAD and GET stays inconclusive; a 404 is broken once GET agrees",
  async () => {
    const methods: string[] = [];
    const server = await checkUrl(PRODUCT, (_input, init) => {
      methods.push(init?.method ?? "GET");
      return Promise.resolve(respond(503));
    });
    assertEquals(methods, ["HEAD", "GET"]);
    assertEquals([server.ok, server.inconclusive], [false, true]);
    let calls = 0;
    const gone = await checkUrl(PRODUCT, () => {
      calls++;
      return Promise.resolve(respond(404));
    });
    assertEquals(
      [calls, gone.ok, gone.inconclusive ?? false],
      [2, false, false],
    );
    // Some hosts answer 404 to HEAD for a page that exists.
    const headOnly = await checkUrl(PRODUCT, (_input, init) =>
      Promise.resolve(respond(init?.method === "HEAD" ? 404 : 206)),
    );
    assertEquals(headOnly.ok, true);
  },
);

Deno.test(
  "a Shopify feed with no products is not a complete catalogue",
  async () => {
    const catalogue = await readShopifyCatalogue(
      "https://londonhealthcompany.co.uk",
      {
        deadline: Date.now() + 5000,
        staggerStartMs: 0,
        staggerMaxMs: 0,
        now: Date.now,
        sleep: () => Promise.resolve(),
        fetchPage: () =>
          Promise.resolve({
            response: Response.json({ products: [] }),
            hit429: false,
          }),
      },
    );
    assertEquals(
      [catalogue.complete, catalogue.empty, catalogue.handles.size],
      [false, true, 0],
    );
  },
);

Deno.test(
  "empty catalogue rows get the HTTP check; 5xx raises nothing; an open alert suppresses a repeat",
  async () => {
    await captureHandler(() => import("./index.ts"));
    const { runVerification } = await import("./index.ts");
    const originalFetch = globalThis.fetch;
    const updates: Array<{ id: string; value: Record<string, unknown> }> = [];
    const inserted: Array<Record<string, unknown>> = [];
    const lookups: string[] = [];
    const logs: Array<Record<string, unknown>> = [];
    const pages: string[] = [];
    const row = (id: string) => ({
      id,
      provider_id: "london-health-company",
      url: `https://londonhealthcompany.co.uk/products/${id}`,
      test_name: id,
      url_verified_at: null,
    });
    globalThis.fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);
      if (url.hostname === "database.test") {
        if (url.pathname.endsWith("provider_tests")) {
          if (req.method === "PATCH") {
            updates.push({
              id: url.searchParams.get("id") ?? "",
              value: (await req.json()) as Record<string, unknown>,
            });
            return Response.json([]);
          }
          return Response.json(["live", "gone", "gone-again", "down"].map(row));
        }
        if (url.pathname.endsWith("scraper_alerts")) {
          if (req.method === "GET") {
            const message = url.searchParams.get("message") ?? "";
            // The look for alerts to close at the end names no message.
            if (!message) return Response.json([]);
            lookups.push(message);
            assertEquals(url.searchParams.get("acknowledged"), "eq.false");
            assertEquals(url.searchParams.get("alert_type"), "eq.broken_url");
            return Response.json(
              message.endsWith("for gone-again") ? [{ id: "open-alert" }] : [],
            );
          }
          inserted.push((await req.json()) as Record<string, unknown>);
          return Response.json([]);
        }
        logs.push((await req.json()) as Record<string, unknown>);
        return Response.json([]);
      }
      if (url.pathname === "/products.json")
        return Response.json({ products: [] });
      pages.push(url.pathname);
      if (url.pathname.endsWith("/down"))
        return new Response("", { status: 503 });
      if (url.pathname.includes("/gone"))
        return new Response("", { status: 404 });
      return new Response("", { status: 200 });
    };
    try {
      await runVerification(
        createClient("https://database.test", "test-only-key", {
          auth: { persistSession: false },
        }),
        "empty-feed-run",
        null,
        Date.now() + 20_000,
      );
      assertEquals(new Set(pages).size, 4);
      assertEquals(updates.map((u) => [u.id, u.value["url_verified"]]).sort(), [
        ["eq.gone", false],
        ["eq.gone-again", false],
        ["eq.live", true],
      ]);
      assertEquals(lookups.length, 2);
      assertEquals(
        inserted.map((alert) => alert["message"]),
        ["URL check failed (the page was not found) for gone"],
      );
      const details = logs[0]?.["details"] as {
        ok: number;
        broken: number;
        inconclusive: number;
        summary: Record<string, { method: string }>;
      };
      assertEquals(
        [details.ok, details.broken, details.inconclusive],
        [1, 2, 1],
      );
      assertEquals(details.summary["london-health-company"]?.method, "http");
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);
