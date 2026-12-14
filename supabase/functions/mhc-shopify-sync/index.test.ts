import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const SECRET = "test-only-not-a-real-secret-0123456789";
Deno.env.set("SUPABASE_URL", "https://database.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
const handler = await captureHandler(() => import("./index.ts"));
const { LOLA_FALLBACK_WRITES, EMPTY_FEED_MESSAGE } = await import("./index.ts");

interface Recorded {
  method: string;
  table: string;
  query: string;
  body: unknown;
}

/** Fakes the database and the provider sites; returns everything that was sent. */
function install(sites: (url: URL) => Response | null) {
  const original = globalThis.fetch;
  const db: Recorded[] = [];
  const external: string[] = [];
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);
    if (url.hostname === "database.test") {
      const table = url.pathname.split("/").pop() ?? "";
      const body =
        req.method === "GET" ? null : await req.json().catch(() => null);
      db.push({ method: req.method, table, query: url.search, body });
      if (table === "mhc_sync_secret") return Response.json(SECRET);
      if (table === "mhc_feed_page") return Response.json(null);
      if (table === "scrape_runs" && req.method === "POST")
        return Response.json({ id: "run-1" });
      if (table === "provider_tests" && req.method === "GET") {
        if (url.search.includes("in_stock"))
          return Response.json([
            {
              id: "row-peak",
              url: "https://lolahealth.com/products/peak-insights",
              price: 190,
              in_stock: true,
            },
          ]);
        // maybeSingle lookup of an existing row by URL.
        return Response.json({ id: "existing-row" });
      }
      return Response.json({ id: "written" });
    }
    external.push(url.href);
    const reply = sites(url);
    if (!reply) throw new Error(`unexpected request to ${url.href}`);
    return reply;
  };
  return { db, external, restore: () => (globalThis.fetch = original) };
}

const call = (provider: string) =>
  handler(
    new Request(`https://fn.test/mhc-shopify-sync?provider=${provider}`, {
      method: "POST",
      headers: { "x-mhc-sync-secret": SECRET },
    }),
  );

const runUpdates = (db: Recorded[]) =>
  db
    .filter((r) => r.table === "scrape_runs" && r.method === "PATCH")
    .map((r) => r.body as Record<string, unknown>);
const catalogueWrites = (db: Recorded[]) =>
  db.filter((r) => r.table === "provider_tests" && r.method !== "GET");

Deno.test("fallback writes are off", () => {
  assertEquals(LOLA_FALLBACK_WRITES, false);
});

Deno.test(
  "Clinilabs: a normal feed still updates rows and records success",
  async () => {
    const env = install((url) =>
      url.hostname === "www.clinilabs.co.uk" &&
      url.pathname === "/products.json"
        ? Response.json({
            products: [
              {
                handle: "iron-check",
                title: "Iron Check",
                product_type: "Blood Test",
                tags: [],
                body_html: "<p>Checks iron.</p>",
                variants: [{ title: "Default", price: "49.00" }],
              },
              {
                handle: "gift-card",
                title: "Gift Card",
                product_type: "giftcard",
                tags: [],
                variants: [{ title: "Default", price: "10.00" }],
              },
            ],
          })
        : null,
    );
    try {
      const response = await call("clinilabs");
      const body = await response.json();
      assertEquals(
        [body.ok, body.seen, body.updated, body.skipped_junk],
        [true, 2, 1, 1],
      );
      assertEquals(env.external, [
        "https://www.clinilabs.co.uk/products.json?limit=250&page=1",
      ]);
      const update = catalogueWrites(env.db).find(
        (r) =>
          (r.body as Record<string, unknown>)["test_name"] === "Iron Check",
      );
      assert(update, "the product row is updated");
      assertEquals((update.body as Record<string, unknown>)["price"], 49);
      const final = runUpdates(env.db).at(-1);
      assertEquals([final?.["status"], final?.["tests_seen"]], ["success", 2]);
    } finally {
      env.restore();
    }
  },
);

Deno.test(
  "Clinilabs: an empty feed is an error run, writes nothing and starts no fallback",
  async () => {
    const env = install((url) =>
      url.pathname === "/products.json"
        ? Response.json({ products: [] })
        : null,
    );
    try {
      const response = await call("clinilabs");
      const body = await response.json();
      assertEquals(
        [body.ok, body.error, body.lola_fallback],
        [false, EMPTY_FEED_MESSAGE, "not_applicable"],
      );
      assertEquals(env.external.length, 1);
      assertEquals(catalogueWrites(env.db), []);
      const updates = runUpdates(env.db);
      assertEquals(updates.length, 1);
      assertEquals(updates[0]?.["status"], "error");
      assertEquals(updates[0]?.["tests_seen"], 0);
      assertEquals(updates[0]?.["errors"], [
        { message: "Shopify product feed empty" },
      ]);
    } finally {
      env.restore();
    }
  },
);

Deno.test(
  "Lola: an empty feed is an error run and the fallback only records what it found",
  async () => {
    const page = (price: string) =>
      new Response(
        `<script type="application/ld+json">${JSON.stringify({
          "@type": "Product",
          name: "Test",
          offers: {
            "@type": "Offer",
            price,
            priceCurrency: "GBP",
            availability: "https://schema.org/InStock",
          },
        })}</script>`,
        { status: 200 },
      );
    const env = install((url) => {
      if (url.pathname === "/products.json")
        return Response.json({ products: [] });
      if (url.pathname === "/sitemap.xml")
        return new Response(
          `<urlset><url><loc>https://lolahealth.com/</loc></url>
         <url><loc>https://lolahealth.com/products/peak-insights</loc></url>
         <url><loc>https://lolahealth.com/products/new-panel</loc></url></urlset>`,
          { status: 200 },
        );
      if (url.pathname === "/products/peak-insights") return page("200.00");
      if (url.pathname === "/products/new-panel") return page("75.00");
      return null;
    });
    try {
      const started = Date.now();
      const response = await call("lola-health");
      const body = await response.json();
      assertEquals(
        [body.ok, body.error, body.lola_fallback, body.lola_fallback_writes],
        [false, EMPTY_FEED_MESSAGE, "finished", false],
      );
      // Stored product first, then the new one, at least 1.5 seconds apart.
      assertEquals(env.external.slice(1), [
        "https://lolahealth.com/sitemap.xml",
        "https://lolahealth.com/products/peak-insights",
        "https://lolahealth.com/products/new-panel",
      ]);
      assert(Date.now() - started >= 1500, "page requests are spaced");
      assertEquals(
        catalogueWrites(env.db),
        [],
        "nothing is written to provider_tests",
      );
      const updates = runUpdates(env.db);
      assertEquals(updates[0]?.["status"], "error");
      assertEquals(updates[0]?.["errors"], [
        { message: "Shopify product feed empty" },
      ]);
      const fallback = (updates[1]?.["metadata"] as Record<string, unknown>)[
        "lola_fallback"
      ] as Record<string, unknown>;
      assertEquals(updates[1]?.["status"], undefined, "the run stays an error");
      assertEquals(
        [
          fallback["writes_enabled"],
          fallback["products_found"],
          fallback["matched"],
          fallback["unmatched"],
          fallback["price_differences"],
          fallback["rows_written"],
          fallback["unmatched_handles"],
        ],
        [false, 2, 1, 1, 1, 0, ["new-panel"]],
      );
      assertEquals((fallback["sample_prices"] as unknown[])[0], {
        handle: "peak-insights",
        name: "Test",
        price: 200,
        in_stock: true,
        source: "json-ld",
        stored_price: 190,
        matched: true,
      });
    } finally {
      env.restore();
    }
  },
);
