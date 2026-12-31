import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  fakeDatabase,
  type FakeRow,
  syncRequest,
  withFakeNetwork,
} from "../_shared/testing/fake-database.ts";

const handler = await captureHandler(() => import("./index.ts"));
const {
  medicalDiagnosisPrice,
  medicalDiagnosisProductPage,
  medicalDiagnosisCandidates,
  automaticRelistIds,
} = await import("./index.ts");
Deno.test(
  "stored URL matches renamed profiles and reports the scheduled batch position",
  async () => {
    const originalFetch = globalThis.fetch;
    const originalUrl = Deno.env.get("SUPABASE_URL");
    const originalKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    Deno.env.set("SUPABASE_URL", "https://database.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
    const urls = [
      "https://www.medical-diagnosis.co.uk/exam/profiles/a-stable",
      "https://www.medical-diagnosis.co.uk/exam/profiles/b-stable",
      "https://www.medical-diagnosis.co.uk/exam/profiles/ferritin",
    ];
    const rows = urls.map((url, i) => ({
      id: String(i),
      url: i === 2 ? null : url.toUpperCase() + "/?v=1",
      test_name: i === 2 ? "Ferritin" : `Renamed profile ${i}`,
      biomarkers_list: [],
      clinic_phlebotomy_cost: 0,
      image_url: null,
      biomarker_count: 1,
      is_active: true,
    }));
    const fetched: string[] = [];
    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("mhc_sync_secret"))
        return Response.json("test-sync-secret");
      if (url.pathname.endsWith("provider_tests")) return Response.json(rows);
      if (url.pathname.includes("sitemap"))
        return new Response(
          `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`,
        );
      if (url.pathname.includes("/exam/")) {
        fetched.push(url.pathname);
        return new Response(
          '<body class="single-product"><h1>New provider title</h1>Price: <span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&pound;</span>156.00</bdi></span><p>Turnaround Time: 2 days</p></body>',
        );
      }
      return Response.json([]);
    };
    try {
      const response = await handler(
        new Request(
          "https://test.local?provider=medical-diagnosis&dry=1&offset=1&limit=1",
          { headers: { "x-mhc-sync-secret": "test-sync-secret" } },
        ),
      );
      const body = (await response.json()) as {
        matched_urls: number;
        processed: number;
        matched: number;
        written: number;
        batch_index: number;
        batch_count: number;
        slice_size: number;
        sample: Array<{ db_name: string; price: number }>;
      };
      assertEquals(body.matched_urls, 3);
      assertEquals(body.processed, 1);
      assertEquals(body.matched, 1);
      assertEquals(body.written, 0);
      assertEquals(body.batch_index, 1);
      assertEquals(body.batch_count, 5);
      assertEquals(body.slice_size, 1);
      assertEquals(body.sample[0]?.db_name, "Renamed profile 1");
      assertEquals(body.sample[0]?.price, 156);
      assertEquals(fetched, ["/exam/profiles/b-stable"]);
      const urlsResponse = await handler(
        new Request(
          "https://test.local?provider=medical-diagnosis&urls_only=1&offset=30&limit=30",
          { headers: { "x-mhc-sync-secret": "test-sync-secret" } },
        ),
      );
      const urlsBody = (await urlsResponse.json()) as {
        matched_urls: number;
        batch_index: number;
        batch_count: number;
        slice_size: number;
        sample_urls: string[];
      };
      assertEquals(urlsBody.matched_urls, 3);
      assertEquals(urlsBody.batch_index, 1);
      assertEquals(urlsBody.batch_count, 5);
      assertEquals(urlsBody.slice_size, 1);
      assertEquals(urlsBody.sample_urls, urls);
      assertEquals(fetched.length, 1);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalUrl === undefined) Deno.env.delete("SUPABASE_URL");
      else Deno.env.set("SUPABASE_URL", originalUrl);
      if (originalKey === undefined)
        Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
      else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
    }
  },
);

// Copied verbatim from Women's Hormones on 22/11/2026; source:
// https://www.medical-diagnosis.co.uk/exam/profiles/hormones-profiles/womens-hormones/
const womensPriceFixture = `<div class="col-sm-5 qntm_product_page_price_heading">Price:</div>
				<div class="col-sm-3 qntm_product_page_price_txt">
				<span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&pound;</span>156.00</bdi></span>`;

Deno.test(
  "live Women's Hormones WooCommerce amount decodes all four pound representations to 156",
  () => {
    for (const symbol of ["£", "&pound;", "&#163;", "&#xA3;"]) {
      assertEquals(
        medicalDiagnosisPrice(womensPriceFixture.replace("&pound;", symbol)),
        156,
      );
    }
  },
);

Deno.test(
  "prices must be positive product amounts after Price, not related products or plain text",
  () => {
    assertEquals(
      medicalDiagnosisPrice(womensPriceFixture.replace("156.00", "0.00")),
      null,
    );
    assertEquals(
      medicalDiagnosisPrice(
        "Price: Not stated. Sample Requirements " +
          womensPriceFixture.replace("Price:", "Related product:"),
      ),
      null,
    );
    assertEquals(medicalDiagnosisPrice("Price: £156"), null);
    assertEquals(
      medicalDiagnosisProductPage(
        '<body class="single-product">',
        "https://www.medical-diagnosis.co.uk/",
      ),
      false,
    );
    assertEquals(
      medicalDiagnosisProductPage(
        '<body class="archive">',
        "https://www.medical-diagnosis.co.uk/exam/profiles/iron/",
      ),
      false,
    );
  },
);

Deno.test(
  "stored active and automatic delist paths supplement sitemap matches and deduplicate",
  () => {
    const prefix = "https://www.medical-diagnosis.co.uk/exam/profiles/";
    const urls = medicalDiagnosisCandidates(
      [prefix + "iron/"],
      [prefix + "IRON/?v=1", prefix + "alex3/", null],
    );
    assertEquals(urls.length, 2);
    assertEquals(
      urls.map((u) => new URL(u).pathname.toLowerCase()),
      ["/exam/profiles/iron/", "/exam/profiles/alex3/"],
    );
  },
);

Deno.test(
  "only automatic delists within 14 days can re-list; manual exclusions always win",
  () => {
    const now = Date.parse("2026-11-22T06:55:00Z");
    const change = (id: string, change_type: string, age: number) => ({
      provider_test_id: id,
      change_type,
      created_at: new Date(now - age * 86400000).toISOString(),
    });
    assertEquals(
      [
        ...automaticRelistIds(
          [
            change("alex3", "delisted_auto", 0),
            change("boundary", "delisted_auto", 14),
            change("expired", "delisted_auto", 15),
            change("manual", "delisted_auto", 1),
            change("manual", "delisted_manual", 20),
            change("manual-only", "delisted_manual", 1),
          ],
          now,
        ),
      ],
      ["alex3", "boundary"],
    );
  },
);

Deno.test(
  "unreadable or non-product pages leave every stored field untouched and log URL errors; ALEX3 re-lists with audited price",
  async () => {
    const originalFetch = globalThis.fetch;
    const originalUrl = Deno.env.get("SUPABASE_URL");
    const originalKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    Deno.env.set("SUPABASE_URL", "https://database.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
    const prefix = "https://www.medical-diagnosis.co.uk/exam/profiles/";
    const row = (id: string, active: boolean) => ({
      id,
      test_name: id,
      url: prefix + id + "/",
      price: 149,
      is_active: active,
      biomarker_count: 1,
      biomarkers_list: [],
      clinic_phlebotomy_cost: 0,
      image_url: null,
    });
    const active = [
      row("a-priced", true),
      row("b-no-price", true),
      row("c-archive", true),
      row("d-redirect", true),
    ];
    const hidden = [
      row("e-alex3", false),
      row("f-sputum", false),
      row("g-manual", false),
    ];
    const now = new Date().toISOString();
    const changes = hidden.map((r) => ({
      provider_test_id: r.id,
      change_type: "delisted_auto",
      created_at: now,
    }));
    const updates: Array<{ id: string; body: Record<string, unknown> }> = [];
    const logs: Array<Record<string, unknown>> = [];
    const runs: Array<{ errors: Array<{ url: string; message: string }> }> = [];
    const fetched: string[] = [];
    globalThis.fetch = async (input, init) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      if (url.pathname.endsWith("mhc_sync_secret"))
        return Response.json("test-sync-secret");
      if (url.pathname.endsWith("provider_tests")) {
        if (request.method === "PATCH") {
          const id = (url.searchParams.get("id") ?? "").replace("eq.", "");
          updates.push({
            id,
            body: (await request.json()) as Record<string, unknown>,
          });
          return Response.json([{ id }]);
        }
        return Response.json(
          url.searchParams.get("is_active") === "eq.false" ? hidden : active,
        );
      }
      if (url.pathname.endsWith("product_change_log")) {
        if (request.method === "POST") {
          logs.push((await request.json()) as Record<string, unknown>);
          return Response.json([]);
        }
        if (url.searchParams.get("change_type") === "eq.delisted_manual") {
          return Response.json(
            url.searchParams.has("provider_test_id") &&
              url.searchParams.get("provider_test_id")?.startsWith("eq.")
              ? []
              : [
                  {
                    provider_test_id: "g-manual",
                    change_type: "delisted_manual",
                    created_at: now,
                  },
                ],
          );
        }
        return Response.json(changes);
      }
      if (url.pathname.endsWith("biomarker_hub")) return Response.json([]);
      if (url.pathname.endsWith("scrape_runs")) {
        runs.push(await request.json());
        return Response.json([]);
      }
      if (url.pathname.includes("sitemap"))
        return new Response(
          `<urlset><url><loc>${prefix}a-priced/</loc></url></urlset>`,
        );
      if (url.pathname.includes("/exam/")) {
        const id = url.pathname.split("/").filter(Boolean).pop() ?? "";
        fetched.push(id);
        const html = `<body class="${id === "c-archive" ? "archive" : "single-product"}"><h1>${id}</h1>${["b-no-price", "f-sputum"].includes(id) ? "Price: unavailable" : womensPriceFixture.replace("156.00", id === "e-alex3" ? "331.00" : "156.00")}</body>`;
        const response = new Response(html);
        if (id === "d-redirect")
          Object.defineProperty(response, "url", {
            value: "https://www.medical-diagnosis.co.uk/",
          });
        return response;
      }
      throw new Error("Unexpected request path: " + url.pathname);
    };
    try {
      const answers: number[] = [];
      for (const offset of [0, 30, 60, 90, 120]) {
        const response = await handler(
          new Request(
            `https://test.local?provider=medical-diagnosis&offset=${offset}&limit=30`,
            { headers: { "x-mhc-sync-secret": "test-sync-secret" } },
          ),
        );
        answers.push(response.status);
        await response.body?.cancel();
      }
      // The second batch holds two pages and could read neither, so that
      // call failed. The others read a page or had none to read.
      assertEquals(answers, [200, 502, 200, 200, 200]);
      assertEquals(
        updates.map((u) => u.id),
        ["a-priced", "e-alex3"],
      );
      assertEquals(updates[0]?.body["price"], 156);
      assertEquals(updates[0]?.body["url_verified"], true);
      assertEquals(typeof updates[0]?.body["last_validated_at"], "string");
      assertEquals(updates[1]?.body["is_active"], true);
      assertEquals(updates[1]?.body["price"], 331);
      assertEquals(logs.length, 1);
      assertEquals(logs[0]?.["change_type"], "relisted_auto");
      assertEquals(logs[0]?.["new_value"], {
        is_active: true,
        price: 331,
        url: prefix + "e-alex3/",
      });
      assertEquals(fetched.includes("g-manual"), false);
      const errors = runs.flatMap((r) => r.errors);
      for (const id of ["b-no-price", "c-archive", "d-redirect", "f-sputum"]) {
        assertEquals(
          errors.some(
            (e) =>
              e.url === prefix + id + "/" && e.message === "price not readable",
          ),
          true,
        );
      }
      assertEquals(new Set(fetched).size, 6);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalUrl === undefined) Deno.env.delete("SUPABASE_URL");
      else Deno.env.set("SUPABASE_URL", originalUrl);
      if (originalKey === undefined)
        Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
      else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
    }
  },
);

Deno.test(
  "an out-of-stock page is a review item, sets in_stock false only, and never makes the run partial",
  async () => {
    const { OUT_OF_STOCK_REASON, medicalDiagnosisOutOfStock } =
      await import("./index.ts");
    assertEquals(
      medicalDiagnosisOutOfStock('<body class="single-product outofstock">'),
      true,
    );
    assertEquals(
      medicalDiagnosisOutOfStock('<body class="single-product instock">'),
      false,
    );
    const originalFetch = globalThis.fetch;
    const originalUrl = Deno.env.get("SUPABASE_URL");
    const originalKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    Deno.env.set("SUPABASE_URL", "https://database.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
    const base = "https://www.medical-diagnosis.co.uk/exam/profiles";
    const urls = [`${base}/lupus-anticoagulant/`];
    const rows = [
      {
        id: "lupus",
        test_name: "Lupus Anticoagulant",
        price: 99,
        in_stock: true,
        url: urls[0],
        biomarkers_list: [],
        clinic_phlebotomy_cost: 0,
        image_url: null,
        biomarker_count: 1,
        is_active: true,
      },
    ];
    const patches: Array<{ query: string; body: unknown }> = [];
    const runs: Array<Record<string, unknown>> = [];
    let stockMarked = false;
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      if (url.pathname.endsWith("mhc_sync_secret"))
        return Response.json("test-sync-secret");
      if (url.pathname.endsWith("provider_tests")) {
        if (req.method === "PATCH") {
          patches.push({ query: url.search, body: await req.json() });
          return Response.json([]);
        }
        return Response.json(rows);
      }
      if (url.pathname.endsWith("scrape_runs")) {
        runs.push((await req.json()) as Record<string, unknown>);
        return Response.json([]);
      }
      if (url.pathname.includes("sitemap"))
        return new Response(
          `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`,
        );
      if (url.pathname.includes("/exam/"))
        return new Response(
          stockMarked
            ? '<body class="single-product"><div class="product type-product outofstock"><h1>Lupus Anticoagulant</h1><p class="stock out-of-stock">Out of stock</p></div></body>'
            : '<body class="single-product"><h1>Lupus Anticoagulant</h1></body>',
        );
      return Response.json([]);
    };
    const call = async () =>
      (await (
        await handler(
          new Request(
            "https://test.local?provider=medical-diagnosis&offset=0&limit=25",
            { headers: { "x-mhc-sync-secret": "test-sync-secret" } },
          ),
        )
      ).json()) as {
        status: string;
        out_of_stock: number;
        errors: Array<{ url?: string; message: string }>;
        review_items: Array<Record<string, unknown>>;
      };
    try {
      // A priceless page with no out-of-stock mark is still a real failure,
      // and it was this run's only page: nothing was read.
      const failed = await call();
      assertEquals(failed.status, "error");
      assertEquals(failed.errors, [
        { url: urls[0], message: "price not readable" },
      ]);
      assertEquals([failed.review_items, patches], [[], []]);

      // Marked out of stock: success, no errors, one review item.
      stockMarked = true;
      const body = await call();
      assertEquals(body.errors, []);
      assertEquals(body.status, "success");
      assertEquals(body.out_of_stock, 1);
      const item = {
        kind: "stock",
        message: OUT_OF_STOCK_REASON,
        url: urls[0],
        test_id: "lupus",
        test_name: "Lupus Anticoagulant",
      };
      assertEquals(body.review_items, [item]);
      const run = runs.at(-1) ?? {};
      assertEquals(
        [run["status"], run["errors"], run["tests_deactivated"]],
        ["success", [], 0],
      );
      assertEquals(
        (run["metadata"] as { review_items: unknown }).review_items,
        [item],
      );
      // The only write is in_stock = false on the matching row.
      assertEquals(
        patches.map((p) => p.body),
        [{ in_stock: false }],
      );
      assertEquals(patches[0]?.query.includes("id=eq.lupus"), true);

      // A row already marked out of stock is not written again.
      if (rows[0]) rows[0].in_stock = false;
      patches.length = 0;
      assertEquals((await call()).status, "success");
      assertEquals(patches, []);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalUrl === undefined) Deno.env.delete("SUPABASE_URL");
      else Deno.env.set("SUPABASE_URL", originalUrl);
      if (originalKey === undefined)
        Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
      else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
    }
  },
);

const PROFILES = "https://www.medical-diagnosis.co.uk/exam/profiles";
const productPage = (
  name: string,
  markers: string[],
  stock = "instock",
  price = "156.00",
) =>
  `<body class="single-product"><div id="product-1" class="product ${stock}"><h1>${name}</h1>${womensPriceFixture.replace("156.00", price)}<p>Turnaround Time: 2 days</p><div class="qntm_product_exams_txt"><ul>${markers.map((marker) => `<li>${marker}</li>`).join("")}</ul></div></div></body>`;

interface ListedTest {
  slug: string;
  markers: string[] | null;
  extra?: FakeRow;
}

/**
 * One run of the first of the five parts. The given tests are that part:
 * the other four are filled with tests this run must not ask for.
 */
async function run(
  part: ListedTest[],
  pages: Record<string, string | number>,
  options: {
    query?: string;
    sitemaps?: number[];
    /** Addresses in the sitemap that no stored test has. */
    alsoOnSale?: string[];
    /** Stored tests whose address has left the sitemap. */
    left?: string[];
  } = {},
) {
  const tests: ListedTest[] = [
    ...part,
    ...Array.from({ length: part.length * 4 }, (_, i) => ({
      slug: `z-other-part-${i}`,
      markers: ["Ferritin"],
    })),
  ];
  const rows: FakeRow[] = tests.map(({ slug, markers, extra }) => ({
    id: slug,
    provider_id: "medical-diagnosis",
    test_name: slug,
    url: `${PROFILES}/${slug}/`,
    price: 100,
    is_active: true,
    in_stock: true,
    biomarker_count: markers?.length ?? null,
    biomarkers_list: markers,
    clinic_phlebotomy_cost: 24,
    image_url: "https://images.test/kept.jpg",
    ...extra,
  }));
  const database = fakeDatabase({
    provider_tests: rows,
    biomarker_hub: [
      { id: "h1", name: "Ferritin", synonyms: [], status: "active" },
      { id: "h2", name: "Vitamin D", synonyms: ["25-OH"], status: "active" },
    ],
  });
  const sitemaps = options.sitemaps ?? [200, 200];
  const onSale = [
    ...(options.alsoOnSale ?? []),
    ...rows
      .filter((row) => !options.left?.includes(String(row["id"])))
      .map((row) => String(row["url"])),
  ];
  const read: string[] = [];
  let asked = 0;
  const response = await withFakeNetwork(
    database,
    (request) => {
      if (request.url.includes("sitemap")) {
        const status = sitemaps[asked++] ?? 200;
        return new Response(
          status === 200
            ? `<urlset>${onSale.map((url) => `<url><loc>${url}</loc></url>`).join("")}</urlset>`
            : "",
          { status },
        );
      }
      read.push(request.url);
      const page =
        pages[request.url] ??
        pages[request.url.replace(/\/$/, "").split("/").pop() ?? ""];
      return typeof page === "string"
        ? new Response(page)
        : new Response("", { status: page ?? 404 });
    },
    () =>
      handler(
        syncRequest(
          options.query ?? "provider=medical-diagnosis&offset=0&limit=30",
        ),
      ),
  );
  const log = database.writes.find((write) => write.table === "scrape_runs");
  const metadata = (log?.body["metadata"] ?? {}) as FakeRow;
  return {
    httpStatus: response.status,
    body: (await response.json()) as FakeRow,
    database,
    log: log?.body ?? {},
    check: (metadata["biomarker_check"] ?? {}) as FakeRow,
    review: (metadata["review_items"] ?? []) as FakeRow[],
    row: (id: string) => rows.find((row) => row["id"] === id) ?? {},
    read,
    /** Every price written, by the row it went to. */
    prices: database.writes
      .filter((write) => write.method === "PATCH" && "price" in write.body)
      .map((write) => [write.ids[0], write.body["price"]]),
  };
}

Deno.test(
  "a page that answers 404 has answered; any other unread page is named and nothing read is an error",
  async () => {
    const tests = ["a", "b", "c"].map((slug) => ({
      slug,
      markers: ["Ferritin"],
    }));
    const good = productPage("A", ["Ferritin"]);
    const gone = await run(tests, { a: good, b: good });
    assertEquals(gone.log["status"], "success");
    assertEquals(gone.log["errors"], []);
    assertEquals(
      gone.review.map((item) => [item["kind"], item["test_id"]]),
      [["listing", "c"]],
    );
    assertEquals("last_validated_at" in gone.row("c"), false);

    const some = await run(tests, { a: good, b: 503, c: good });
    assertEquals(some.log["status"], "partial");
    assertEquals(some.log["errors"], [
      { url: `${PROFILES}/b/`, message: "the page answered HTTP 503" },
    ]);
    assertEquals("last_validated_at" in some.row("b"), false);
    assertEquals([some.check["compared"], some.check["unreadable"]], [2, 1]);

    assertEquals([some.httpStatus, "error" in some.body], [200, false]);

    const none = await run(tests, { a: 429, b: 429, c: 429 });
    assertEquals(none.log["status"], "error");
    // The caller hears it too, in one sentence.
    assertEquals(none.httpStatus, 502);
    assertEquals(
      none.body["error"],
      `The run failed: the page answered HTTP 429 (${PROFILES}/a/), and 2 more.`,
    );
    // Every page gone is a shop that moved, not three removed tests.
    assertEquals((await run(tests, {})).log["status"], "error");
    const noSitemap = await run(
      tests,
      { a: good, b: good, c: good },
      { sitemaps: [500, 500] },
    );
    assertEquals(noSitemap.log["status"], "error");
    const halfSitemap = await run(
      tests,
      { a: good, b: good, c: good },
      { sitemaps: [200, 500] },
    );
    assertEquals(halfSitemap.log["status"], "partial");
  },
);

Deno.test(
  "lists are compared by marker, a different one is never overwritten, an empty one is filled",
  async () => {
    const { row, check, review, log } = await run(
      [
        { slug: "a-same", markers: ["Vitamin D", "Ferritin"] },
        { slug: "b-other", markers: ["Vitamin D"] },
        { slug: "c-empty", markers: [] },
        { slug: "d-silent", markers: ["Ferritin"] },
      ],
      {
        "a-same": productPage("A", ["Ferritin", "25-OH"]),
        "b-other": productPage("B", ["Vitamin D", "Ferritin"]),
        "c-empty": productPage("C", ["Ferritin"]),
        "d-silent": productPage("D", []),
      },
    );
    assertEquals(log["status"], "success");
    assertEquals([check["part"], check["match"], check["differ"]], [1, 1, 1]);
    assertEquals([check["filled"], check["unreadable"]], [1, 1]);
    assertEquals(row("a-same")["biomarkers_list"], ["Vitamin D", "Ferritin"]);
    assertEquals(row("b-other")["biomarkers_list"], ["Vitamin D"]);
    assertEquals(row("c-empty")["biomarkers_list"], ["Ferritin"]);
    assertEquals(row("c-empty")["biomarker_count"], 1);
    assertEquals(row("d-silent")["biomarkers_list"], ["Ferritin"]);
    assertEquals(
      review.map((item) => [item["kind"], item["stored"], item["provider"]]),
      [["biomarkers", ["Vitamin D"], ["Vitamin D", "Ferritin"]]],
    );
  },
);

Deno.test(
  "a price shown again puts a test back in stock, and a dry run writes and logs nothing",
  async () => {
    const soldOut = [
      { slug: "a", markers: ["Ferritin"], extra: { in_stock: false } },
    ];
    const back = await run(soldOut, { a: productPage("A", ["Ferritin"]) });
    assertEquals(
      [
        back.row("a")["in_stock"],
        back.row("a")["price"],
        back.row("a")["total_expected_cost"],
      ],
      // No total is sent: the database works it out from the price and the fee rules.
      [true, 156, undefined],
    );
    const stillOut = await run(soldOut, {
      a: productPage("A", ["Ferritin"], "outofstock"),
    });
    assertEquals(stillOut.row("a")["in_stock"], false);
    assertEquals(
      stillOut.review.map((item) => item["kind"]),
      ["stock"],
    );
    const dry = await run(
      soldOut,
      { a: productPage("A", ["Ferritin"]) },
      { query: "provider=medical-diagnosis&offset=0&limit=30&dry=1" },
    );
    assertEquals(
      dry.database.writes.map((write) => write.table),
      ["edge_function_logs"],
    );
    assertEquals(dry.body["matched"], 1);
  },
);

// Two products Medical Diagnosis sells. Until 29/12/2026 the page of the first
// wrote £43 over the second in every run, for up to twelve minutes.
const SINGLE =
  "https://www.medical-diagnosis.co.uk/exam/all-tests/hormones/testosterone/";
const PAIR_PAGES = {
  testosterone: productPage("Testosterone", [], "instock", "43.00"),
  "testosterone-profile": productPage(
    "Testosterone Profile",
    ["Ferritin"],
    "instock",
    "142.00",
  ),
};
const profileTest = {
  slug: "testosterone-profile",
  markers: ["Ferritin"],
  extra: { test_name: "Testosterone Profile", price: 142 },
};

Deno.test(
  "Testosterone (£43) and Testosterone Profile (£142) never write to each other's row",
  async () => {
    // As on the site: only the profile is listed, both are in the sitemap.
    const one = await run([profileTest], PAIR_PAGES, { alsoOnSale: [SINGLE] });
    assertEquals(one.prices, [["testosterone-profile", 142]]);
    assertEquals(
      one.read.some((address) => address === SINGLE),
      false,
    );
    assertEquals(
      one.row("testosterone-profile")["url"],
      `${PROFILES}/testosterone-profile/`,
    );

    const both = await run(
      [
        {
          slug: "testosterone",
          markers: null,
          extra: { test_name: "Testosterone", url: SINGLE, price: 43 },
        },
        profileTest,
      ],
      PAIR_PAGES,
    );
    assertEquals(both.prices, [
      ["testosterone", 43],
      ["testosterone-profile", 142],
    ]);

    // Even when the profile is withdrawn, the single test does not replace it.
    const withdrawn = await run(
      [profileTest],
      { testosterone: PAIR_PAGES.testosterone },
      { alsoOnSale: [SINGLE], left: ["testosterone-profile"] },
    );
    assertEquals(withdrawn.prices, []);
    assertEquals(withdrawn.row("testosterone-profile")["price"], 142);
  },
);

Deno.test(
  "a test whose address left the sitemap is followed by its full name only",
  async () => {
    const moved = `${PROFILES}/a-new-section/mens-iron-profile/`;
    const tests = [
      {
        slug: "iron-old",
        markers: ["Ferritin"],
        extra: { test_name: "Men\u2019s Iron Profile" },
      },
    ];
    const pages = {
      [moved]: productPage("Men&#8217;s Iron Profile", ["Ferritin"]),
      "mens-iron": productPage("Men's Iron", ["Ferritin"], "instock", "20.00"),
    };
    const alsoOnSale = [`${PROFILES}/a-new-section/mens-iron/`, moved];
    const all = (options: Parameters<typeof run>[2]) =>
      run(tests, pages, { alsoOnSale, ...options });
    // Its own address is still on sale: nothing else is even read.
    assertEquals((await all({})).read, [`${PROFILES}/iron-old/`]);

    const followed = await all({ left: ["iron-old"] });
    assertEquals(followed.prices, [["iron-old", 156]]);
    assertEquals(followed.row("iron-old")["url"], moved);
    assertEquals(
      followed.review
        .filter((item) => item["url"] === moved)
        .map((item) => item["message"]),
      ["The provider moved this test to a new address. We followed it."],
    );
    // The old address still redirects to the new page, and is read after it.
    const redirected = await run(
      [...tests, { slug: "y-in-the-next-part", markers: ["Ferritin"] }],
      { ...pages, "iron-old": pages[moved] ?? 404 },
      { alsoOnSale, left: ["iron-old"] },
    );
    assertEquals(redirected.read, [...alsoOnSale, `${PROFILES}/iron-old/`]);
    assertEquals(redirected.prices, [["iron-old", 156]]);
    assertEquals(redirected.row("iron-old")["url"], moved);
    // A sitemap that was not read cannot say an address has left it.
    const unsure = await all({ left: ["iron-old"], sitemaps: [200, 500] });
    assertEquals(unsure.prices, []);
  },
);
