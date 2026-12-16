import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const SECRET = "test-only-not-a-real-secret-0123456789";
Deno.env.set("SUPABASE_URL", "https://database.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
const handler = await captureHandler(() => import("./index.ts"));
const { LOLA_PAGE_SYNC_WRITES, EMPTY_FEED_MESSAGE } = await import("./index.ts");

interface Recorded {
  method: string;
  table: string;
  query: string;
  body: unknown;
}

/** Fakes the database and the provider sites; returns everything that was sent. */
function install(
  sites: (url: URL) => Response | null,
  previousRuns: unknown[] = [],
) {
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
      // The previous Lola run, read for rows pending deactivation.
      if (table === "scrape_runs" && req.method === "GET")
        return Response.json(previousRuns);
      if (table === "provider_tests" && req.method === "GET") {
        if (url.search.includes("clinic_phlebotomy_cost"))
          return Response.json([
            {
              id: "row-peak",
              url: "https://lolahealth.com/products/peak-insights",
              test_name: "Peak Insights 70",
              price: 190,
              total_expected_cost: 235,
              in_stock: true,
              clinic_phlebotomy_cost: 35,
            },
            {
              id: "row-ferritin",
              url: "https://lolahealth.com/products/ferritin",
              test_name: "Ferritin",
              price: 12,
              total_expected_cost: 12,
              in_stock: true,
              clinic_phlebotomy_cost: 0,
            },
          ]);
        // maybeSingle lookup of an existing row by URL.
        return Response.json({
          id: "existing-row",
          biomarkers_list: url.search.includes("has-list") ? ["Stored"] : [],
          biomarker_count: null,
        });
      }
      if (table === "provider_tests" && req.method === "POST")
        return Response.json({ id: NEW_ROW_ID });
      // No section mapping matches "Blood tests", as in production today.
      if (table === "provider_section_category_map")
        return Response.json([
          { source_section: "thyroid", canonical_category: "thyroid", needs_review: false },
        ]);
      if (table === "scraper_alerts" && req.method === "GET")
        return Response.json([
          { id: "alert-ferritin", provider_id: "lola-health", message: "URL check failed (redirected away from product) for Ferritin" },
          { id: "alert-peak", provider_id: "lola-health", message: "URL check failed (HTTP 404) for Peak Insights 70" },
        ]);
      if (table === "scraper_alerts")
        return Response.json([{ id: "alert-ferritin" }]);
      return Response.json({ id: "written" });
    }
    external.push(url.href);
    const reply = sites(url);
    if (!reply) throw new Error(`unexpected request to ${url.href}`);
    return reply;
  };
  return { db, external, restore: () => (globalThis.fetch = original) };
}

const NEW_ROW_ID = "0f0f0f0f-0000-4000-8000-000000000001";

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

Deno.test("Lola page sync writes are on", () => {
  assertEquals(LOLA_PAGE_SYNC_WRITES, true);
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
  "Clinilabs: a Single Marker product with an empty list stores the analyte; a stored list is kept",
  async () => {
    const product = (handle: string, title: string, product_type: string) => ({
      handle,
      title,
      product_type,
      tags: [],
      variants: [{ title: "Default", price: "39.00" }],
    });
    const env = install((url) =>
      url.pathname === "/products.json"
        ? Response.json({
            products: [
              product("amylase-blood-test", "Amylase Blood Test", "Single Marker"),
              product("has-list-blood-test", "Ferritin Blood Test", "Single Marker"),
              product("well-man", "Well Man Blood Test", "Blood Test"),
            ],
          })
        : null,
    );
    try {
      await (await call("clinilabs")).json();
      const byName = (name: string) =>
        catalogueWrites(env.db).find(
          (r) => (r.body as Record<string, unknown>)["test_name"] === name,
        )?.body as Record<string, unknown>;
      const amylase = byName("Amylase Blood Test");
      assertEquals(
        [amylase["biomarkers_list"], amylase["biomarkers_not_stated"], amylase["biomarker_count"]],
        [["Amylase"], false, 1],
      );
      assertEquals("biomarkers_list" in byName("Ferritin Blood Test"), false);
      assertEquals("biomarkers_list" in byName("Well Man Blood Test"), false);
    } finally {
      env.restore();
    }
  },
);

Deno.test(
  "Clinilabs: an empty feed is an error run and writes nothing",
  async () => {
    const env = install((url) =>
      url.pathname === "/products.json"
        ? Response.json({ products: [] })
        : null,
    );
    try {
      const response = await call("clinilabs");
      const body = await response.json();
      assertEquals([body.ok, body.error], [false, EMPTY_FEED_MESSAGE]);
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

const lolaSites = (url: URL): Response | null => {
  const variant = (name: string, price: string) => ({
    "@type": "Product",
    name: `Peak Insights 70: ${name}`,
    offers: {
      "@type": "Offer",
      price,
      priceCurrency: "GBP",
      availability: "https://schema.org/InStock",
      url: "https://lolahealth.com/products/peak-insights?purchase=once",
    },
  });
  if (url.pathname === "/sitemap.xml")
    return new Response(
      `<urlset><url><loc>https://lolahealth.com/</loc></url>
       <url><loc>https://lolahealth.com/products/peak-insights</loc></url>
       <url><loc>https://lolahealth.com/products/lola-health-gift-card</loc></url>
       <url><loc>https://lolahealth.com/products/brain-mri-scan</loc></url>
       <url><loc>https://lolahealth.com/products/new-panel</loc></url></urlset>`,
      { status: 200 },
    );
  if (url.pathname === "/products/peak-insights")
    return new Response(
      `<script type="application/ld+json">${JSON.stringify({
        "@type": "ProductGroup",
        name: "Peak Insights 70",
        hasVariant: [
          variant("Phlebotomist for a Home Visit", "235.00"),
          variant("Book a venous draw at a clinic", "235.00"),
          variant("Arrange your own Phlebotomist", "200.00"),
        ],
      })}</script>`,
      { status: 200 },
    );
  // A new add-on blood test: Lola's own record, type add_on, under Blood tests.
  if (url.pathname === "/products/new-panel") {
    const record = JSON.stringify({
      product: {
        id: "prod_NEW1",
        title: "New Panel",
        subtitle: null,
        description: "Measures one marker.",
        handle: "new-panel",
        is_giftcard: false,
        thumbnail: "https://shop.lolahealth.com/api/media/file/new.png",
        type_id: "ptyp_ADDON",
      },
      type: { id: "ptyp_ADDON", value: "add_on" },
    });
    const ld = [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { position: 1, name: "Home", item: "https://lolahealth.com/" },
          { position: 2, name: "Blood tests", item: "https://lolahealth.com/blood-tests" },
        ],
      },
      {
        "@type": "Product",
        name: "New Panel",
        offers: {
          "@type": "Offer",
          price: "29.00",
          priceCurrency: "GBP",
          availability: "https://schema.org/InStock",
          url: "https://lolahealth.com/products/new-panel?purchase=once",
        },
      },
    ]
      .map((n) => `<script type="application/ld+json">${JSON.stringify(n)}</script>`)
      .join("");
    return new Response(
      `${ld}<script>self.__next_f.push([1,${JSON.stringify(record)}])</script>`,
      { status: 200 },
    );
  }
  if (url.hostname === "shop.lolahealth.com" && url.pathname === "/api/media/file/new.png")
    return new Response(new Uint8Array([137, 80, 78, 71]), {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  if (url.pathname === "/products/lola-health-gift-card" || url.pathname === "/products/brain-mri-scan")
    throw new Error("gift cards and scans must never be requested");
  // The retired product now answers with the general listing page.
  if (url.pathname === "/products/ferritin") {
    const listing = new Response("<html>All blood tests</html>", {
      status: 200,
    });
    // What fetch reports after following the redirect.
    Object.defineProperty(listing, "url", {
      value: "https://lolahealth.com/blood-tests",
    });
    return listing;
  }
  return null;
};

Deno.test(
  "Lola: the page sync is the normal path, reads no feed and writes the price fields",
  async () => {
    const env = install(lolaSites);
    try {
      const started = Date.now();
      const response = await call("lola-health");
      const body = await response.json();
      assertEquals(
        [body.ok, body.mode, body.writes, body.state, body.status],
        [true, "page-sync", true, "finished", "success"],
      );
      assert(
        !env.external.some((href) => href.includes("products.json")),
        "no Shopify feed request",
      );
      assert(Date.now() - started >= 1500, "page requests are spaced");
      const writes = catalogueWrites(env.db).filter(
        (r) => r.method === "PATCH" && !("image_url" in ((r.body ?? {}) as Record<string, unknown>)),
      );
      assertEquals(writes.length, 1, "one row updated, none deactivated");
      const patch = writes[0]?.body as Record<string, unknown>;
      assertEquals(
        [patch["price"], patch["base_price"], patch["total_expected_cost"]],
        [200, 200, 200],
      );
      // Self-arranged is free; Lola's own draw is 35 more.
      assertEquals(
        [
          patch["collection_fee_type"],
          patch["collection_fee_amount"],
          patch["clinic_phlebotomy_cost"],
          patch["home_phlebotomy_cost"],
        ],
        ["self_arranged", 35, 35, 35],
      );
      assertEquals(typeof patch["last_validated_at"], "string");
      assertEquals(typeof patch["scraped_at"], "string");
      for (const key of Object.keys(patch))
        assert(
          !/is_active|phlebotomy_included|_available|_option/.test(key),
          `${key} must not be written`,
        );
      const final = runUpdates(env.db).at(-1) ?? {};
      assertEquals(
        [
          final["status"],
          final["tests_seen"],
          final["tests_updated"],
          final["tests_unchanged"],
          final["tests_deactivated"],
        ],
        ["success", 2, 1, 0, 0],
      );
      assertEquals(final["tests_new"], 1);
      const sync = (final["metadata"] as Record<string, unknown>)[
        "lola_page_sync"
      ] as Record<string, unknown>;
      const delisting = sync["delisting"] as Record<string, unknown>;
      assertEquals(delisting["pending_ids"], ["row-ferritin"]);
      assertEquals(sync["not_in_catalogue_handles"], [
        "lola-health-gift-card",
        "brain-mri-scan",
        "new-panel",
      ]);
      // The new blood test is inserted once, as an add-on, with the provider's
      // accreditation only where every stored row agrees (none stated here).
      const inserts = catalogueWrites(env.db).filter((r) => r.method === "POST");
      assertEquals(inserts.length, 1);
      const created = inserts[0]?.body as Record<string, unknown>;
      assertEquals(
        [created["provider_id"], created["provider_test_id"], created["test_name"], created["price"], created["is_addon"], created["is_active"], created["description_source"]],
        ["lola-health", "new-panel", "New Panel", 29, true, true, "scraped_verbatim"],
      );
      assert(!("lab_ukas_accredited" in created));
      const fresh = sync["new_products"] as Record<string, unknown>;
      assertEquals([fresh["gift_cards"], fresh["mri_scans"]], [1, 1]);
      const listed = env.db.find(
        (r) =>
          r.table === "product_change_log" &&
          (r.body as Record<string, unknown>)["change_type"] === "listed_auto",
      );
      assert(listed, "the listing is logged");
      // No section mapping matches, so the row has no category and is flagged.
      assertEquals(
        [created["source_section"], "canonical_category" in created, "category" in created],
        ["blood-tests", false, false],
      );
      assertEquals(
        (listed.body as Record<string, Record<string, unknown>>)["new_value"]?.["category_review"],
        true,
      );
      assertEquals(fresh["category_review"], ["new-panel"]);
      const metadata = final["metadata"] as Record<string, unknown>;
      assertEquals(metadata["review_count"], 1);
      // The image is copied into our storage in the same run, under the row id.
      const upload = env.db.find(
        (r) => r.method === "POST" && r.table === `${NEW_ROW_ID}.png`,
      );
      assert(upload, "the image is uploaded to provider-test-images/lola-health");
      const repoint = catalogueWrites(env.db).find(
        (r) => "image_url" in ((r.body ?? {}) as Record<string, unknown>) && r.method === "PATCH",
      );
      assertEquals(
        (repoint?.body as Record<string, unknown>)["image_url"],
        `https://database.test/storage/v1/object/public/provider-test-images/lola-health/${NEW_ROW_ID}.png`,
      );
    } finally {
      env.restore();
    }
  },
);

Deno.test(
  "Lola: a row pending from the previous run is deactivated with its reason recorded",
  async () => {
    const env = install(lolaSites, [
      {
        id: "run-0",
        metadata: {
          dry_run: false,
          lola_page_sync: { delisting: { pending_ids: ["row-ferritin"] } },
        },
      },
    ]);
    try {
      await (await call("lola-health")).json();
      const off = catalogueWrites(env.db).find(
        (r) => (r.body as Record<string, unknown>)["is_active"] === false,
      );
      assert(off, "the row is deactivated");
      assert(off.query.includes("row-ferritin"));
      const log = env.db.find((r) => r.table === "product_change_log");
      assertEquals(
        (log?.body as Record<string, Record<string, unknown>>)["new_value"],
        {
          is_active: false,
          reason: "not in sitemap, lands on a listing page",
        },
      );
      const final = runUpdates(env.db).at(-1) ?? {};
      assertEquals(final["tests_deactivated"], 1);
      const sync = (final["metadata"] as Record<string, unknown>)[
        "lola_page_sync"
      ] as Record<string, Record<string, unknown[]>>;
      assertEquals(sync["delisting"]?.["deactivated"]?.length, 1);
      // The delisted test's open broken_url alert is closed in the same run;
      // the alert for a test that is still listed is not.
      const closes = env.db.filter(
        (r) => r.table === "scraper_alerts" && r.method === "PATCH",
      );
      assertEquals(closes.length, 1);
      assert(closes[0]?.query.includes("alert-ferritin"));
      assert(!closes[0]?.query.includes("alert-peak"));
      assertEquals((closes[0]?.body as Record<string, unknown>)["acknowledged"], true);
      assertEquals(
        (final["metadata"] as Record<string, unknown>)["broken_url_alerts_closed"],
        1,
      );
    } finally {
      env.restore();
    }
  },
);

Deno.test("Lola: ?dry=1 reads the pages and writes nothing", async () => {
  const env = install(lolaSites);
  try {
    const response = await handler(
      new Request("https://fn.test/mhc-shopify-sync?provider=lola-health&dry=1", {
        method: "POST",
        headers: { "x-mhc-sync-secret": SECRET },
      }),
    );
    assertEquals((await response.json()).writes, false);
    assertEquals(catalogueWrites(env.db), []);
  } finally {
    env.restore();
  }
});
