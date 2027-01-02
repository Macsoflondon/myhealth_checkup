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
  medicalDiagnosisDescription,
  medicalDiagnosisPrice,
  medicalDiagnosisWasPrice,
  medicalDiagnosisProductPage,
  medicalDiagnosisCandidates,
  medicalDiagnosisSection,
  medicalDiagnosisUnpriced,
  medicalDiagnosisDrawFee,
  medicalDiagnosisSample,
  medicalDiagnosisResultTime,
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
      if (url.pathname.endsWith("mhc_sync_secret")) {
        return Response.json("test-sync-secret");
      }
      if (url.pathname.endsWith("provider_tests")) return Response.json(rows);
      if (url.pathname.includes("sitemap")) {
        return new Response(
          `<urlset>${urls
            .map((u) => `<url><loc>${u}</loc></url>`)
            .join("")}</urlset>`,
        );
      }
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
      if (originalKey === undefined) {
        Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
      } else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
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
    // Hidden two months ago: a job's delisting never expires.
    const then = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const changes = [
      ...hidden.map((r) => ({
        provider_test_id: r.id,
        change_type: "delisted_auto",
        created_at: then,
      })),
      {
        provider_test_id: "g-manual",
        change_type: "delisted_manual",
        created_at: new Date(Date.now() - 90 * 86_400_000).toISOString(),
      },
    ];
    const updates: Array<{ id: string; body: Record<string, unknown> }> = [];
    const logs: Array<Record<string, unknown>> = [];
    const runs: Array<{ errors: Array<{ url: string; message: string }> }> = [];
    const fetched: string[] = [];
    globalThis.fetch = async (input, init) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      if (url.pathname.endsWith("mhc_sync_secret")) {
        return Response.json("test-sync-secret");
      }
      if (url.pathname.endsWith("provider_tests")) {
        if (request.method === "PATCH") {
          const id = (url.searchParams.get("id") ?? "").replace("eq.", "");
          updates.push({
            id,
            body: (await request.json()) as Record<string, unknown>,
          });
          return Response.json([{ id }]);
        }
        return Response.json([...active, ...hidden]);
      }
      if (url.pathname.endsWith("product_change_log")) {
        if (request.method === "POST") {
          logs.push((await request.json()) as Record<string, unknown>);
          return Response.json([]);
        }
        const asked = url.searchParams.get("provider_test_id") ?? "";
        return Response.json(
          changes.filter((c) => asked.includes(c.provider_test_id)),
        );
      }
      if (url.pathname.endsWith("biomarker_hub")) return Response.json([]);
      if (url.pathname.endsWith("provider_test_history"))
        return Response.json([]);
      if (url.pathname.endsWith("scrape_runs")) {
        runs.push(await request.json());
        return Response.json([]);
      }
      if (url.pathname.includes("sitemap")) {
        return new Response(
          `<urlset><url><loc>${prefix}a-priced/</loc></url></urlset>`,
        );
      }
      if (url.pathname.includes("/exam/")) {
        const id = url.pathname.split("/").filter(Boolean).pop() ?? "";
        fetched.push(id);
        if (id === "f-sputum") return new Response(UNPRICED_PAGE);
        const html = `<body class="${
          id === "c-archive" ? "archive" : "single-product"
        }"><h1>${id}</h1>${
          id === "b-no-price"
            ? "Price: unavailable"
            : womensPriceFixture.replace(
                "156.00",
                id === "e-alex3" ? "331.00" : "156.00",
              )
        }</body>`;
        const response = new Response(html);
        if (id === "d-redirect") {
          Object.defineProperty(response, "url", {
            value: "https://www.medical-diagnosis.co.uk/",
          });
        }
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
      // call failed. In the third the hidden test's page was read and shows no
      // price: it stays hidden and says nothing about the others.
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
      assertEquals(errors.length, 3);
      for (const id of ["b-no-price", "c-archive", "d-redirect"]) {
        assertEquals(
          errors.some(
            (e) =>
              e.url === prefix + id + "/" &&
              e.message === "the price could not be read",
          ),
          true,
        );
      }
      assertEquals(new Set(fetched).size, 6);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalUrl === undefined) Deno.env.delete("SUPABASE_URL");
      else Deno.env.set("SUPABASE_URL", originalUrl);
      if (originalKey === undefined) {
        Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
      } else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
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
      if (url.pathname.endsWith("mhc_sync_secret")) {
        return Response.json("test-sync-secret");
      }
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
      if (url.pathname.includes("sitemap")) {
        return new Response(
          `<urlset>${urls
            .map((u) => `<url><loc>${u}</loc></url>`)
            .join("")}</urlset>`,
        );
      }
      if (url.pathname.includes("/exam/")) {
        return new Response(
          stockMarked
            ? '<body class="single-product"><div class="product type-product outofstock"><h1>Lupus Anticoagulant</h1><p class="stock out-of-stock">Out of stock</p></div></body>'
            : '<body class="single-product"><h1>Lupus Anticoagulant</h1></body>',
        );
      }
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
        { url: urls[0], message: "the price could not be read" },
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
      if (originalKey === undefined) {
        Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
      } else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
    }
  },
);

// The price row of Sputum, read on 31/12/2026: the page is up, nothing is sold.
const UNPRICED_PAGE = `<body class="single-product"><h1>Sputum</h1><div class="col-sm-5 qntm_product_page_price_heading">Price:</div>
				<div class="col-sm-3 qntm_product_page_price_txt">
								</div>
				<div class="col-sm-4 qntm_product_page_price_cartbtn">
								</div>
			</div>
			<div class="row qntm_product_page_details_row">
				<div class="col-sm-5 qntm_product_page_samples_heading">Sample Requirements:</div></body>`;

const PROFILES = "https://www.medical-diagnosis.co.uk/exam/profiles";
const productPage = (
  name: string,
  markers: string[],
  stock = "instock",
  price = "156.00",
) =>
  `<body class="single-product"><div id="product-1" class="product ${stock}"><h1>${name}</h1>${womensPriceFixture.replace(
    "156.00",
    price,
  )}<p>Turnaround Time: 2 days</p><div class="qntm_product_exams_txt"><ul>${markers
    .map((marker) => `<li>${marker}</li>`)
    .join("")}</ul></div></div></body>`;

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
    robots?: string;
    /** Where the shop sends the address of a test, by its slug. */
    redirects?: Record<string, string>;
    changes?: FakeRow[];
    /** On insert, as the exclusion trigger decides. */
    accept?: (table: string, row: FakeRow) => boolean;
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
  const database = fakeDatabase(
    {
      provider_tests: rows,
      product_change_log: options.changes ?? [],
      biomarker_hub: [
        { id: "h1", name: "Ferritin", synonyms: [], status: "active" },
        { id: "h2", name: "Vitamin D", synonyms: ["25-OH"], status: "active" },
      ],
    },
    options.accept ? { accept: options.accept } : {},
  );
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
      if (new URL(request.url).pathname.includes("sitemap")) {
        const status = sitemaps[asked++] ?? 200;
        return new Response(
          status === 200
            ? `<urlset>${onSale
                .map((url) => `<url><loc>${url}</loc></url>`)
                .join("")}</urlset>`
            : "",
          { status },
        );
      }
      if (new URL(request.url).pathname === "/robots.txt") {
        return new Response(options.robots ?? "", {
          status: options.robots === undefined ? 404 : 200,
        });
      }
      read.push(request.url);
      const page =
        pages[request.url] ??
        pages[request.url.replace(/\/$/, "").split("/").pop() ?? ""];
      const response =
        typeof page === "string"
          ? new Response(page)
          : new Response("", { status: page ?? 404 });
      const slug = request.url.replace(/\/$/, "").split("/").pop() ?? "";
      const landed = options.redirects?.[slug];
      if (landed) Object.defineProperty(response, "url", { value: landed });
      return response;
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
      { url: `${PROFILES}/b/`, message: "the provider's site had a fault" },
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
      `The run failed: the provider asked us to slow down (${PROFILES}/a/), and 2 more.`,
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
  "lists are compared by marker: the page's takes the place of a different one and fills an empty one",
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
    assertEquals([check["part"], check["match"], check["differ"]], [1, 2, 0]);
    assertEquals(
      [check["filled"], check["replaced"], check["unreadable"]],
      [1, 1, 1],
    );
    assertEquals(row("a-same")["biomarkers_list"], ["Vitamin D", "Ferritin"]);
    assertEquals(row("b-other")["biomarkers_list"], ["Vitamin D", "Ferritin"]);
    assertEquals(row("b-other")["biomarker_count"], 2);
    assertEquals(row("c-empty")["biomarkers_list"], ["Ferritin"]);
    assertEquals(row("c-empty")["biomarker_count"], 1);
    assertEquals(row("d-silent")["biomarkers_list"], ["Ferritin"]);
    assertEquals(
      review.map((item) => [item["test_id"], item["message"]]),
      [
        [
          "b-other",
          "Our list had 1 biomarkers and the provider's page lists 2. We now show the provider's list. Only theirs: Ferritin.",
        ],
      ],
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
    // The call log row is there, and nothing else was written.
    assertEquals(dry.database.writes, []);
    assertEquals(
      dry.database.tables["edge_function_logs"]?.map((row) => row["status"]),
      ["success"],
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
  extra: { test_name: "Testosterone Profile", price: 141 },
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
          extra: { test_name: "Testosterone", url: SINGLE, price: 42 },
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
    assertEquals(withdrawn.row("testosterone-profile")["price"], 141);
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

const lastPart = {
  query: "provider=medical-diagnosis&offset=120&limit=30",
};
const NEW_PROFILE = `${PROFILES}/thyroid-health-profiles/thyroid-plus/`;
const newRow = (result: Awaited<ReturnType<typeof run>>) =>
  result.database.writes.find(
    (write) => write.table === "provider_tests" && write.method === "POST",
  )?.body;

Deno.test(
  "a run that finds every test as stored writes one stamp and reports no update",
  async () => {
    const tests = ["a", "b"].map((slug) => ({ slug, markers: ["Ferritin"] }));
    const pages = {
      a: productPage("A", ["Ferritin"]),
      b: productPage("B", ["Ferritin"]),
    };
    const first = await run(tests, pages);
    assertEquals(
      [first.log["tests_updated"], first.log["tests_unchanged"]],
      [2, 0],
    );
    const second = await run(
      tests.map((test) => ({ ...test, extra: { ...first.row(test.slug) } })),
      pages,
    );
    assertEquals(
      [second.log["tests_updated"], second.log["tests_unchanged"]],
      [0, 2],
    );
    const writes = second.database.writes.filter(
      (write) => write.table === "provider_tests",
    );
    assertEquals(
      writes.map((write) => [write.ids, Object.keys(write.body).sort()]),
      [
        [
          ["a", "b"],
          ["last_validated_at", "scraped_at"],
        ],
      ],
    );
  },
);

Deno.test("a sale shows the new price, never the old one", () => {
  const amount = (value: string) =>
    `<span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&pound;</span>${value}</bdi></span>`;
  const sale = `Price:</div><div><del aria-hidden="true">${amount(
    "156.00",
  )}</del> <span class="screen-reader-text">Original price was: &pound;156.00.</span><ins aria-hidden="true">${amount(
    "120.00",
  )}</ins></div>Sample Requirements`;
  assertEquals(medicalDiagnosisPrice(sale), 120);
  // A sale price that cannot be read is no price, not the old one.
  assertEquals(
    medicalDiagnosisPrice(sale.replace(amount("120.00"), "Ask us")),
    null,
  );
  // A sale further down the page belongs to another product.
  assertEquals(
    medicalDiagnosisPrice(`${womensPriceFixture}Sample Requirements${sale}`),
    156,
  );
  // The struck-through price is the was price. A page not on sale has none.
  assertEquals(medicalDiagnosisWasPrice(sale), 156);
  assertEquals(
    medicalDiagnosisWasPrice(womensPriceFixture + "Sample Requirements"),
    null,
  );
  assertEquals(
    medicalDiagnosisWasPrice(`${womensPriceFixture}Sample Requirements${sale}`),
    null,
  );
  assertEquals(
    medicalDiagnosisWasPrice(sale.replace(amount("156.00"), "Ask us")),
    null,
  );
});

Deno.test(
  "a sale's struck-through price is stored as the was price, and removed when the sale ends",
  async () => {
    const amount = (value: string) =>
      `<span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&pound;</span>${value}</bdi></span>`;
    const onSale = (name: string, was: string, now: string) =>
      `<body class="single-product"><div id="product-1" class="product instock"><h1>${name}</h1><div>Price:</div><div><del aria-hidden="true">${amount(was)}</del> <ins aria-hidden="true">${amount(now)}</ins></div><div>Sample Requirements: Blood</div><p>Turnaround Time: 2 days</p><div class="qntm_product_exams_txt"><ul><li>Ferritin</li></ul></div></div></body>`;
    const listed = (slug: string, extra: FakeRow) => ({
      slug,
      markers: ["Ferritin"],
      extra,
    });
    const result = await run(
      [
        listed("sale", { original_price: null }),
        listed("ended", { original_price: 180, was_price: 180 }),
        // Struck through at the price itself: no reduction.
        listed("same", { original_price: 156 }),
      ],
      {
        sale: onSale("sale", "156.00", "120.00"),
        ended: productPage("ended", ["Ferritin"]),
        same: onSale("same", "120.00", "120.00"),
      },
    );
    assertEquals(
      ["sale", "ended", "same"].map((id) => [
        result.row(id)["price"],
        result.row(id)["original_price"],
        result.row(id)["was_price"],
      ]),
      [
        [120, 156, 156],
        [156, null, null],
        [120, null, null],
      ],
    );
  },
);

Deno.test(
  "an empty price row is a test the provider does not sell now; many at once are in doubt",
  async () => {
    assertEquals(medicalDiagnosisUnpriced(UNPRICED_PAGE), true);
    for (const html of [
      womensPriceFixture + "Sample Requirements",
      "Price: unavailable Sample Requirements",
      '<body class="single-product">',
      UNPRICED_PAGE.replace('cartbtn">', 'cartbtn"><a>Add to cart</a>'),
    ]) {
      assertEquals(medicalDiagnosisUnpriced(html), false);
    }

    const tests = ["a", "b", "c", "d", "e"].map((slug) => ({
      slug,
      markers: ["Ferritin"],
    }));
    const good = productPage("A", ["Ferritin"]);
    const one = await run(tests, {
      a: UNPRICED_PAGE,
      b: good,
      c: good,
      d: good,
      e: good,
    });
    // The delisting job may act: this test's check date ages and it is hidden.
    assertEquals([one.log["status"], one.log["errors"]], ["success", []]);
    assertEquals("last_validated_at" in one.row("a"), false);
    assertEquals(
      one.review.map((item) => [item["kind"], item["test_id"]]),
      [["listing", "a"]],
    );
    const four = await run(tests, {
      a: UNPRICED_PAGE,
      b: UNPRICED_PAGE,
      c: UNPRICED_PAGE,
      d: UNPRICED_PAGE,
      e: good,
    });
    assertEquals(four.log["status"], "partial");
  },
);

Deno.test("a new profile is added by the last batch, once", async () => {
  const tests = [{ slug: "a", markers: ["Ferritin"] }];
  const pages = {
    "z-other-part-3": productPage("Z", ["Ferritin"]),
    [NEW_PROFILE]: productPage("Thyroid Plus", ["Ferritin"]),
    [SINGLE]: productPage("Testosterone", []),
  };
  const alsoOnSale = [NEW_PROFILE, SINGLE];
  const earlier = await run(
    tests,
    { a: pages[NEW_PROFILE] ?? 404 },
    {
      alsoOnSale,
    },
  );
  assertEquals([earlier.log["tests_new"], newRow(earlier)], [0, undefined]);
  // Every batch's log says how many products are not listed.
  const counts = (result: typeof earlier) => {
    const metadata = result.log["metadata"] as FakeRow;
    return [metadata["unlisted_products"], metadata["unlisted_profiles"]];
  };
  assertEquals(counts(earlier), [2, 1]);

  const last = await run(tests, pages, { ...lastPart, alsoOnSale });
  assertEquals([last.log["status"], last.log["tests_new"]], ["success", 1]);
  assertEquals(counts(last), [2, 1]);
  const added = newRow(last) ?? {};
  assertEquals(
    [
      added["provider_id"],
      added["test_name"],
      added["url"],
      added["price"],
      added["is_active"],
      added["provider_test_id"],
      added["source_section"],
      added["clinic_visit_available"],
      added["home_kit_available"],
      // Not stated on the page, and 0 would say "included in the price".
      added["clinic_phlebotomy_cost"],
      added["gp_review_included"],
      added["biomarkers_list"],
    ],
    [
      "medical-diagnosis",
      "Thyroid Plus",
      NEW_PROFILE,
      156,
      true,
      "thyroid-plus",
      "thyroid-health",
      true,
      false,
      null,
      null,
      ["Ferritin"],
    ],
  );
  for (const column of [
    "canonical_category",
    "category",
    "total_expected_cost",
  ]) {
    assertEquals(column in added, false, column);
  }
  assertEquals(
    last.database.writes.find((write) => write.table === "product_change_log")
      ?.body["change_type"],
    "listed_auto",
  );
  // The single test is counted and left for a person: its page is not read.
  assertEquals(
    last.read.filter((url) => url === SINGLE),
    [],
  );
  assertEquals(
    last.review.some((item) => /^1 single tests/.test(String(item["message"]))),
    true,
  );
  assertEquals((last.log["metadata"] as FakeRow)["unlisted_urls"], alsoOnSale);

  // Nothing is added in a dry run, or when the owner excluded the product.
  const dry = await run(tests, pages, {
    query: `${lastPart.query}&dry=1`,
    alsoOnSale,
  });
  assertEquals(
    [newRow(dry), (dry.body["added"] as unknown[]).length],
    [undefined, 1],
  );
  const excluded = await run(tests, pages, {
    ...lastPart,
    alsoOnSale,
    accept: (table) => table !== "provider_tests",
  });
  assertEquals(
    [
      excluded.log["tests_new"],
      (excluded.body["not_added"] as FakeRow[])[0]?.["reason"],
    ],
    [0, "on the owner's exclusion list"],
  );
});

Deno.test(
  "a new profile is not added when it has no price, is not a test, or has a stored name",
  async () => {
    const tests = [
      { slug: "a", markers: null, extra: { test_name: "Thyroid Plus" } },
    ];
    const at = (slug: string) => `${PROFILES}/new/${slug}/`;
    const result = await run(
      tests,
      {
        "z-other-part-3": productPage("Z", ["Ferritin"]),
        "n1-twin": productPage("Thyroid Plus", []),
        "n2-unpriced": UNPRICED_PAGE,
        "n3-scan": productPage("Full Body Scan", []),
        "n4-down": 503,
        "n5-other": "<html>An article</html>",
        "n6-late": productPage("Late", []),
      },
      {
        ...lastPart,
        alsoOnSale: [
          "n1-twin",
          "n2-unpriced",
          "n3-scan",
          "n4-down",
          "n5-other",
          "n6-late",
        ].map(at),
      },
    );
    assertEquals(
      [newRow(result), result.log["status"]],
      [undefined, "success"],
    );
    assertEquals(
      (result.body["not_added"] as FakeRow[]).map((item) => item["reason"]),
      [
        "a stored test has this name at another address",
        "no price on the page",
        "a scan",
        "the provider's site had a fault",
        "the page is not a product page we can read",
        "left for the next run",
      ],
    );
  },
);

Deno.test(
  "a hidden test comes back however long ago a job hid it; a person's stays off and is named",
  async () => {
    const off = (slug: string) => ({
      slug,
      markers: ["Ferritin"],
      extra: { is_active: false },
    });
    const change = (id: string, type: string, day: string) => ({
      id: `${id}-${type}`,
      provider_id: "medical-diagnosis",
      provider_test_id: id,
      change_type: type,
      created_at: `2026-${day}T00:00:00Z`,
    });
    const page = productPage("A", ["Ferritin"]);
    const result = await run(
      ["a-job", "b-person", "c-no-entry", "d-relisted"].map(off),
      {
        "a-job": page,
        "b-person": page,
        "c-no-entry": page,
        "d-relisted": 503,
      },
      {
        // Seven days of the year ago or ten months: it makes no difference.
        changes: [
          change("a-job", "delisted_auto", "02-01"),
          change("b-person", "delisted_manual", "01-01"),
          change("b-person", "delisted_auto", "12-01"),
          // Newest entry is not a job's delisting.
          change("d-relisted", "delisted_auto", "11-01"),
          change("d-relisted", "relisted_auto", "11-02"),
        ],
      },
    );
    assertEquals(result.row("a-job")["is_active"], true);
    assertEquals(result.row("a-job")["price"], 156);
    for (const id of ["b-person", "c-no-entry", "d-relisted"]) {
      assertEquals(
        [result.row(id)["is_active"], result.row(id)["price"]],
        [false, 100],
        id,
      );
    }
    assertEquals(
      result.review
        .filter((item) => /switched off here/.test(String(item["message"])))
        .map((item) => item["test_id"]),
      ["b-person", "c-no-entry"],
    );
    // The page of a test that is off anyway failing is not our failure.
    assertEquals(result.log["status"], "success");
  },
);

Deno.test("robots.txt that closes the pages stops the reading", async () => {
  const result = await run(
    [{ slug: "a", markers: ["Ferritin"] }],
    { a: productPage("A", ["Ferritin"]) },
    { robots: "User-agent: *\nDisallow: /exam/" },
  );
  assertEquals([result.read, result.httpStatus], [[], 502]);
  assertEquals(result.log["errors"], [
    {
      url: `${PROFILES}/a/`,
      message:
        "the provider's robots.txt asks automated readers not to open it",
    },
  ]);
});

Deno.test("the section of the shop comes from the address", () => {
  assertEquals(medicalDiagnosisSection(NEW_PROFILE), [
    { key: "thyroid-health", label: "Thyroid health" },
  ]);
  assertEquals(medicalDiagnosisSection(`${PROFILES}/lone-page/`), []);
});

Deno.test(
  "a clinician review comes from the product's own description: stated, denied or not stated",
  async () => {
    const described = (name: string, words: string) =>
      `<head><meta property="og:description" content="${words}"></head>${productPage(name, ["Ferritin"])}`;
    const listed = (slug: string, review: boolean | null) => ({
      slug,
      markers: ["Ferritin"],
      extra: { gp_review_included: review },
    });
    const result = await run(
      [listed("stated", null), listed("denied", true), listed("silent", true)],
      {
        stated: described(
          "stated",
          "A profile of forty markers. Every result is reviewed by a doctor before it is sent to you.",
        ),
        denied: described(
          "denied",
          "A profile of forty markers for a wellness readout. It does not include a doctor review.",
        ),
        silent: described(
          "silent",
          "A profile of forty markers that checks the liver, the kidneys and the thyroid.",
        ),
      },
    );
    assertEquals(
      ["stated", "denied", "silent"].map(
        (id) => result.row(id)["gp_review_included"],
      ),
      [true, false, null],
    );
  },
);

/** A real product page that gives no description of its product. */
const NO_DESCRIPTION_PAGE = await Deno.readTextFile(
  new URL("./fixtures/stool-culture-no-description.html", import.meta.url),
);
const withHead = (page: string, tags: string) =>
  page.replace("</head>", `${tags}</head>`);

Deno.test(
  "a description comes only from the product's own places, never from the page's text",
  () => {
    // No og:description and no product record: the page's menu, its company
    // blurb and its disclaimer are not about the product.
    assertEquals(medicalDiagnosisDescription(NO_DESCRIPTION_PAGE), null);
    // The page's own tag, encoded twice as the site writes it.
    assertEquals(
      medicalDiagnosisDescription(
        withHead(
          NO_DESCRIPTION_PAGE,
          '<meta property="og:description" content="Finds the bacteria behind a gut infection in children&amp;#8217;s &amp;#038; adults&amp;#8217; stool samples." />',
        ),
      ),
      "Finds the bacteria behind a gut infection in children’s & adults’ stool samples.",
    );
    // The product's own record, when the tag is missing.
    const record = JSON.stringify({
      "@context": "https://schema.org/",
      "@type": "Product",
      name: "Stool Culture / Bacteria PCR",
      description:
        "<p>Finds the bacteria behind a gut infection &amp; names them.</p>",
    });
    assertEquals(
      medicalDiagnosisDescription(
        withHead(
          NO_DESCRIPTION_PAGE,
          `<script type="application/ld+json">${record}</script>`,
        ),
      ),
      "Finds the bacteria behind a gut infection & names them.",
    );
    // A "description" in any other script says nothing about the product.
    assertEquals(
      medicalDiagnosisDescription(
        withHead(
          NO_DESCRIPTION_PAGE,
          '<script>var shop = {"description":"Private blood tests for everyone in London and across the United Kingdom, every day."};</script>',
        ),
      ),
      null,
    );
    // The company's blurb in the page's own tag is not a description either.
    assertEquals(
      medicalDiagnosisDescription(
        withHead(
          NO_DESCRIPTION_PAGE,
          '<meta property="og:description" content="Medical Diagnosis is a private clinical pathology laboratory based in North London." />',
        ),
      ),
      null,
    );
  },
);

Deno.test(
  "a stored description the page does not give is removed, and the run says how many had none",
  async () => {
    // What the catalogue held for this test until 31/12/2026: the site's menu.
    const menu =
      "Medical Diagnosis is a private clinical pathology laboratory based in North London. Recent Posts Tired All The Time? --> Home All Tests Allergy Anaemia Kid&#8217;s Health Checks Sports &#038; Fitness 0 No products in the cart.";
    const part = [
      {
        slug: "stool-culture-bacteria-pcr",
        markers: null,
        extra: {
          description: menu,
          description_scraped: menu,
          description_source: "scraped_verbatim",
          description_generated_at: "2026-09-02T10:12:19Z",
        },
      },
      {
        slug: "described",
        markers: ["Ferritin"],
        extra: {
          description: "An older text about this profile, since edited.",
          description_scraped:
            "An older text about this profile, since edited.",
          description_source: "scraped_verbatim",
        },
      },
    ];
    const pages = {
      "stool-culture-bacteria-pcr": NO_DESCRIPTION_PAGE,
      described: `<head><meta property="og:description" content="Checks your iron stores &amp;#038; names what is low, in plain words."></head>${productPage("described", ["Ferritin"])}`,
    };
    const result = await run(part, pages);
    const cleared = result.row("stool-culture-bacteria-pcr");
    assertEquals(
      [
        cleared["description"],
        cleared["description_scraped"],
        cleared["description_source"],
        cleared["description_generated_at"],
        cleared["price"],
      ],
      [null, null, null, null, 95],
    );
    assertEquals(
      result.row("described")["description"],
      "Checks your iron stores & names what is low, in plain words.",
    );
    const metadata = (result.log["metadata"] ?? {}) as FakeRow;
    assertEquals(metadata["without_description"], 1);
    assertEquals(
      result.review
        .filter((item) => String(item["message"]).includes("description"))
        .map((item) => [item["test_id"], item["message"]]),
      [
        [
          "stool-culture-bacteria-pcr",
          "The provider gives no description of this test, so the stored one was removed.",
        ],
      ],
    );
    assertEquals(result.log["status"], "success");
    // Read again, both are as stored: nothing but the check stamp is written.
    const again = await run(
      part.map(({ slug, markers }) => ({
        slug,
        markers,
        extra: { ...result.row(slug) },
      })),
      pages,
    );
    assertEquals(
      again.database.writes
        .filter(
          (write) =>
            write.table === "provider_tests" && "description" in write.body,
        )
        .map((write) => write.ids),
      [],
    );
  },
);

Deno.test(
  "the site's logo is never a test's picture: a stored one is removed, a product's own is kept",
  async () => {
    const LOGO =
      "https://www.medical-diagnosis.co.uk/wp-content/uploads/2018/11/md_logo.png";
    const OWN =
      "https://www.medical-diagnosis.co.uk/wp-content/uploads/2026/01/thyroid-profile.jpg";
    // A default image whose name says nothing, held by six stored tests.
    const DEFAULT =
      "https://www.medical-diagnosis.co.uk/wp-content/uploads/2026/02/share.jpg";
    const withImage = (name: string, image: string) =>
      `<head><meta property="og:image" content="${image}"></head>${productPage(name, ["Ferritin"])}`;
    const listed = (slug: string, image: string | null) => ({
      slug,
      markers: ["Ferritin"],
      extra: { image_url: image },
    });
    const defaults = ["d1", "d2", "d3", "d4", "d5", "d6"];
    const result = await run(
      [
        listed("logo", LOGO),
        listed("fresh", null),
        listed("still-logo", null),
        listed("kept", OWN),
        ...defaults.map((slug) => listed(slug, DEFAULT)),
      ],
      {
        logo: withImage("logo", LOGO),
        fresh: withImage("fresh", OWN),
        "still-logo": withImage("still-logo", LOGO),
        kept: withImage("kept", LOGO),
        ...Object.fromEntries(
          defaults.map((slug) => [slug, withImage(slug, DEFAULT)]),
        ),
        // The pictures themselves answer when asked.
        [LOGO]: "png",
        [OWN]: "jpg",
        [DEFAULT]: "jpg",
      },
    );
    assertEquals(
      ["logo", "fresh", "still-logo", "kept", ...defaults].map(
        (id) => result.row(id)["image_url"],
      ),
      [null, OWN, null, OWN, ...defaults.map(() => null)],
    );
    const metadata = (result.log["metadata"] ?? {}) as FakeRow;
    assertEquals(metadata["pictures_removed"], 7);
    // The logo is never asked for: nothing would be stored from it.
    assertEquals(result.read.includes(LOGO), false);
  },
);

Deno.test(
  "a test Medical Diagnosis renamed takes the page's name",
  async () => {
    const listed = (slug: string, test_name: string) => ({
      slug,
      markers: ["Ferritin"],
      extra: { test_name },
    });
    const result = await run(
      [
        listed("thyroid", "Thyroid Profile I"),
        listed("mix", "3 Hormones - Mix&Match"),
      ],
      {
        thyroid: productPage("Thyroid Profile I plus Premium Report", [
          "Ferritin",
        ]),
        // The site encodes its names twice.
        mix: `<head><meta property="og:title" content="3 Hormones &amp;#8211; Mix&amp;#038;Match"></head>${productPage("x", ["Ferritin"])}`,
      },
    );
    assertEquals(
      ["thyroid", "mix"].map((id) => result.row(id)["test_name"]),
      ["Thyroid Profile I plus Premium Report", "3 Hormones - Mix&Match"],
    );
    assertEquals((result.log["metadata"] as FakeRow)["renamed"], [
      {
        test_id: "thyroid",
        from: "Thyroid Profile I",
        to: "Thyroid Profile I plus Premium Report",
      },
    ]);
  },
);

Deno.test(
  "a report and a number of allergens are never biomarkers, and the number is the count",
  async () => {
    const allergies = "Allergy Profile I (11 Individual Allergens) + IgE";
    const { row } = await run(
      [
        { slug: "report", markers: ["Ferritin", "Premium Report"] },
        { slug: "forty", markers: ["Ferritin", "40 Individual Allergens"] },
        { slug: "twenty", markers: ["20 Individual Allergens"] },
        {
          slug: "named",
          markers: ["11 Individual Allergens", "Ferritin"],
          extra: { test_name: allergies },
        },
      ],
      {
        report: productPage("report", ["Ferritin", "Premium Report"]),
        forty: productPage("forty", ["Ferritin", "40 Individual Allergens"]),
        twenty: productPage("twenty", ["20 Individual Allergens"]),
        // This page says the number in its name only.
        named: productPage(allergies, ["Ferritin"]),
      },
    );
    assertEquals(
      ["report", "forty", "twenty", "named"].map((id) => [
        row(id)["biomarkers_list"],
        row(id)["biomarker_count"],
      ]),
      [
        [["Ferritin"], 1],
        [["Ferritin"], 40],
        [null, 20],
        [["Ferritin"], 11],
      ],
    );
    assertEquals(row("twenty")["biomarkers_not_stated"], true);
  },
);

/** The result time row of a saved page (TORCH, 28/12/2026). */
const resultTimeRow = (value: string) => `
			<div class="row qntm_product_page_details_row">
				<div class="col-sm-5 qntm_product_page_tat_heading">Turnaround Time:</div>
				<div class="col-sm-7 qntm_product_page_tat_txt">${value}</div>
			</div>
			<div class="row qntm_product_page_details_row">
				<div class="col-sm-5 qntm_product_specialinstructions_heading">Special Instructions:</div>
				<div class="col-sm-7 qntm_product_specialinstructions_txt">Fast for 12 hours</div>`;

Deno.test("a result time keeps the unit the page states", () => {
  for (const [value, expected] of [
    ["5 days", "Results in 5 days"],
    ["1 day", "Results in 1 day"],
    ["5 working days", "Results in 5 working days"],
    ["4 hours", "Results in 4 hours"],
    ["4 h", "Results in 4 hours"],
    ["4h", "Results in 4 hours"],
    ["24 hrs", "Results in 24 hours"],
    ["5 d", "Results in 5 days"],
    ["2-3 weeks", "Results in 2\u20133 weeks"],
    ["Same day", "Same-day results"],
    // The instruction in the next row is not the result time.
    ["", null],
    ["Ask us", null],
    ["0 days", null],
  ] as const)
    assertEquals(
      medicalDiagnosisResultTime(resultTimeRow(value)),
      expected,
      value,
    );
  assertEquals(medicalDiagnosisResultTime("<p>Results in 5 days</p>"), null);
});

Deno.test(
  "a stored result time follows the page, and a second run writes nothing",
  async () => {
    const page = (name: string, value: string) =>
      productPage(name, ["Ferritin"]).replace(
        "<p>Turnaround Time: 2 days</p>",
        resultTimeRow(value),
      );
    const stored = {
      turnaround_days_text: "Results in 5 working days",
      turnaround_raw: "Results in 5 working days",
      turnaround_days: 5,
      turnaround_hours: 120,
      turnaround_unit: "days",
      turnaround_not_stated: false,
    };
    const part = [
      { slug: "a-days", markers: ["Ferritin"], extra: stored },
      { slug: "b-hours", markers: ["Ferritin"] },
      { slug: "c-silent", markers: ["Ferritin"], extra: stored },
    ];
    const pages = {
      "a-days": page("a-days", "5 days"),
      "b-hours": page("b-hours", "4 h"),
      "c-silent": page("c-silent", ""),
    };
    const first = await run(part, pages);
    const time = (id: string) => {
      const row = first.row(id);
      return [
        row["turnaround_days_text"],
        row["turnaround_raw"],
        row["turnaround_days"],
        row["turnaround_hours"],
        row["turnaround_unit"],
        row["turnaround_not_stated"],
      ];
    };
    assertEquals(first.log["tests_updated"], 3);
    const five = "Results in 5 days";
    assertEquals(time("a-days"), [five, five, 5, 120, "days", false]);
    const four = "Results in 4 hours";
    assertEquals(time("b-hours"), [four, four, 1, 4, "hours", false]);
    assertEquals(time("c-silent"), [
      null,
      null,
      null,
      null,
      "not_stated",
      true,
    ]);
    const second = await run(
      part.map(({ slug, markers }) => ({
        slug,
        markers,
        extra: first.row(slug),
      })),
      pages,
    );
    assertEquals(second.log["tests_updated"], 0);
    assertEquals(second.log["tests_unchanged"], 3);
  },
);

/** The notice under a product (TORCH, saved 28/12/2026). */
const FEE_NOTICE = `<div class="mkdf-column-content mkdf-grid-col-12 qntm_phlebotomy_genetic_notices">
	<p class="qntm_phlebotomy_text text-center0">Phlebotomy service fee: &pound;24.</p>
	<p class="qntm_genetic_text text-center0">Clinical indications listed are for general informational purposes only.</p></div>`;

Deno.test(
  "the blood draw fee is the one the page states, or none",
  async () => {
    assertEquals(medicalDiagnosisDrawFee(FEE_NOTICE), 24);
    assertEquals(medicalDiagnosisDrawFee("<p>Phlebotomy available.</p>"), null);
    const sample = (kind: string) =>
      `<div>Sample Requirements:</div><div><img title="${kind} Sample"></div>`;
    const page = (name: string, kind: string, notice: string) =>
      productPage(name, ["Ferritin"]).replace(
        "</body>",
        `${sample(kind)}${notice}</body>`,
      );
    const pages = {
      "a-states": page("a-states", "Blood", FEE_NOTICE),
      "b-premium": page("b-premium", "Blood", ""),
      "c-dearer": page("c-dearer", "Blood", FEE_NOTICE.replace("24", "30")),
      "d-swab": page("d-swab", "Swab", ""),
    };
    const part = Object.keys(pages).map((slug) => ({
      slug,
      markers: ["Ferritin"],
      extra: {
        sample_type: slug === "d-swab" ? "Swab" : "Blood",
        clinic_phlebotomy_cost: slug === "d-swab" ? null : 24,
      },
    }));
    const first = await run(part, pages);
    assertEquals(
      Object.keys(pages).map((id) => first.row(id)["clinic_phlebotomy_cost"]),
      [24, null, 30, null],
    );
    const second = await run(
      part.map((test) => ({ ...test, extra: first.row(test.slug) })),
      pages,
    );
    assertEquals(second.log["tests_updated"], 0);
  },
);

Deno.test(
  "an address that opens another test never writes that test's price or name",
  async () => {
    const listed = (slug: string, test_name: string) => ({
      slug,
      markers: ["Ferritin"],
      extra: { test_name },
    });
    // The shop sends an address it no longer has to the nearest one it does.
    const result = await run(
      [
        listed("iron", "Iron Profile"),
        listed("thyroid", "Thyroid Profile I"),
        listed("moved", "Liver Profile"),
      ],
      {
        iron: productPage("Iron Profile", ["Ferritin"]),
        thyroid: productPage(
          "Thyroid Profile II",
          ["Ferritin"],
          "instock",
          "9.00",
        ),
        moved: productPage("Liver Profile", ["Ferritin"]),
      },
      {
        redirects: {
          thyroid: `${PROFILES}/thyroid-profile-ii/`,
          moved: `${PROFILES}/liver-health/liver-profile/`,
        },
      },
    );
    assertEquals(
      [
        result.row("thyroid")["price"],
        result.row("thyroid")["test_name"],
        "last_validated_at" in result.row("thyroid"),
      ],
      [100, "Thyroid Profile I", false],
    );
    // The same full name at the new address is the same test.
    assertEquals(
      [result.row("moved")["price"], result.row("moved")["url"]],
      [156, `${PROFILES}/liver-health/liver-profile/`],
    );
    // It is an answer: a run with a few removed tests is still a success.
    assertEquals(result.log["status"], "success");
    assertEquals((result.log["metadata"] as FakeRow)["pages_gone"], 1);
    assertEquals(
      result.review.map((item) => [item["test_id"], item["message"]]),
      [
        [
          "moved",
          "The provider moved this test to a new address. We followed it.",
        ],
        [
          "thyroid",
          "The provider's address for this test now opens another product. The listing is hidden after 72 hours, once a full round of syncs has read the provider's pages.",
        ],
      ],
    );
  },
);

Deno.test(
  "a hidden test whose address opens another test does not come back as that test",
  async () => {
    const result = await run(
      [
        { slug: "a", markers: ["Ferritin"] },
        {
          slug: "old",
          markers: ["Ferritin"],
          extra: { is_active: false, test_name: "Old Profile" },
        },
      ],
      {
        a: productPage("a", ["Ferritin"]),
        old: productPage("New Profile", ["Ferritin"]),
      },
      {
        redirects: { old: `${PROFILES}/new-profile/` },
        changes: [
          {
            provider_id: "medical-diagnosis",
            provider_test_id: "old",
            change_type: "delisted_auto",
            created_at: "2026-11-01T00:00:00Z",
          },
        ],
      },
    );
    assertEquals(
      [
        result.row("old")["is_active"],
        result.row("old")["price"],
        result.row("old")["test_name"],
      ],
      [false, 100, "Old Profile"],
    );
    assertEquals(result.log["status"], "success");
  },
);

Deno.test(
  "pages in another shape empty no stored fact, and the run says so",
  async () => {
    const slugs = ["a", "b", "c", "d", "e"];
    const words = "What this profile measures, in the words of the laboratory.";
    const listed = () =>
      slugs.map((slug) => ({
        slug,
        markers: ["Ferritin"],
        extra: {
          description: words,
          description_scraped: words,
          description_source: "scraped_verbatim",
          turnaround_days_text: "Results in 2 days",
          turnaround_raw: "Results in 2 days",
          turnaround_days: 2,
          turnaround_hours: 48,
          turnaround_unit: "days",
          turnaround_not_stated: false,
          sample_type: "Blood",
        },
      }));
    const page = (slug: string) =>
      `<meta property="og:description" content="${words}">${productPage(slug, ["Ferritin"])}Sample Requirements: Blood <p>Phlebotomy service fee: £24.</p>`;
    // The site renames its headings. The price is still read.
    const reshaped = (slug: string) =>
      page(slug)
        .replace("og:description", "og:summary")
        .replace("Turnaround Time", "Time to result")
        .replace("Phlebotomy service fee", "Blood draw");
    const pages = (changed: string[]) =>
      Object.fromEntries(
        slugs.map((slug) => [
          slug,
          changed.includes(slug) ? reshaped(slug) : page(slug),
        ]),
      );
    const facts = (row: FakeRow) => [
      row["price"],
      row["description"],
      row["turnaround_days_text"],
      row["turnaround_days"],
      row["clinic_phlebotomy_cost"],
    ];
    const all = await run(listed(), pages(slugs));
    for (const slug of slugs)
      assertEquals(facts(all.row(slug)), [
        156,
        words,
        "Results in 2 days",
        2,
        24,
      ]);
    assertEquals(all.log["status"], "partial");
    assertEquals(
      (all.log["errors"] as FakeRow[]).map((error) => error["message"]),
      ["result time", "description", "blood draw fee"].map(
        (fact) =>
          `5 of 5 pages no longer state the ${fact}: their format may have changed, so none was removed`,
      ),
    );
    assertEquals(all.review, []);
    // One page that stops stating them has changed: its facts go.
    const one = await run(listed(), pages(["b"]));
    assertEquals(facts(one.row("a")), facts(all.row("a")));
    assertEquals(facts(one.row("b")), [156, null, null, null, null]);
    assertEquals(one.row("b")["turnaround_not_stated"], true);
    assertEquals([one.log["status"], one.log["tests_updated"]], ["success", 5]);
  },
);

Deno.test(
  "a batch that reads the wrong amount on most pages writes no price",
  async () => {
    const ids = ["a", "b", "c", "d", "e"];
    const tests = ids.map((slug) => ({ slug, markers: ["Ferritin"] }));
    const pages = (price: (slug: string) => string) =>
      Object.fromEntries(
        ids.map((slug) => [
          slug,
          productPage(slug, ["Vitamin D"], "instock", price(slug)),
        ]),
      );
    const wrong = await run(
      tests,
      pages((slug) => (slug === "e" ? "90.00" : "24.00")),
    );
    assertEquals(wrong.prices, []);
    assertEquals(wrong.log["status"], "partial");
    assertEquals(wrong.row("a")["biomarkers_list"], ["Ferritin"]);
    const half = await run(
      tests,
      pages(() => "50.00"),
    );
    assertEquals(
      ids.map((id) => half.row(id)["price"]),
      [50, 50, 50, 50, 50],
    );
  },
);

Deno.test(
  "a fee that stands where the price was is not written over every test",
  async () => {
    const ids = ["a", "b", "c", "d", "e"];
    const held = [39, 65, 111, 149, 240];
    const ran = await run(
      ids.map((slug, at) => ({
        slug,
        markers: ["Ferritin"],
        extra: { price: held[at] },
      })),
      Object.fromEntries(
        ids.map((slug) => [
          slug,
          productPage(slug, ["Vitamin D"], "instock", "60.00"),
        ]),
      ),
    );
    assertEquals(ran.prices, []);
    assertEquals(ran.log["status"], "partial");
  },
);

Deno.test(
  "a new profile waits when no listed page was read to check its price",
  async () => {
    const ids = ["a", "b", "c", "d"];
    const tests = ids.map((slug) => ({ slug, markers: ["Ferritin"] }));
    const last = (price: string) =>
      run(
        tests,
        {
          ...Object.fromEntries(ids.map((slug) => [slug, 503])),
          [NEW_PROFILE]: productPage(
            "Thyroid Plus",
            ["Ferritin"],
            "instock",
            price,
          ),
        },
        { ...lastPart, alsoOnSale: [NEW_PROFILE] },
      );
    assertEquals(newRow(await last("15600.00")), undefined);
    assertEquals(newRow(await last("156.00"))?.["price"], 156);
  },
);

/** The field of a stool test, saved 28/12/2026: two pictures and no text. */
const FAECES = `<div class="col-sm-5 qntm_product_page_samples_heading">Sample Requirements:</div> <div class="col-sm-7 qntm_product_page_samples_txt"> <img src="data:image/svg+xml,x" title="Faeces Sample" alt="Faeces Sample" data-lazy-src="/images/samples/sample_faeces.png" /><noscript><img src="/images/samples/sample_faeces.png" title="Faeces Sample" alt="Faeces Sample" /></noscript> </div>`;

Deno.test("the sample is the one the page's pictures name", () => {
  const field = (...kinds: string[]) =>
    `<div>Sample Requirements:</div>${kinds.map((kind) => `<img title="${kind} Sample" alt="${kind} Sample">`).join("")}<div>Turnaround Time:</div><p>Blood is taken elsewhere.</p>`;
  for (const [html, expected] of [
    [FAECES, "Stool"],
    [field("Blood"), "Blood"],
    [field("Swab", "Urine"), "Swab"],
    [field("Urine", "Blood"), "Blood"],
    [field("Skin"), "Skin"],
    [field(), null],
    ["Sample Requirements: Blood <p>Turnaround Time: 2 days</p>", "Blood"],
    ["<p>A blood test.</p>", null],
  ] as const)
    assertEquals(medicalDiagnosisSample(html), expected, html.slice(0, 80));
});

Deno.test(
  "a stool test stored as a blood test loses the blood sample and its fee",
  async () => {
    const result = await run(
      [
        {
          slug: "gut",
          markers: ["Ferritin"],
          extra: { sample_type: "Venous blood", clinic_phlebotomy_cost: 24 },
        },
      ],
      {
        gut: productPage("gut", ["Ferritin"]).replace(
          "</body>",
          `${FAECES}</body>`,
        ),
      },
    );
    const row = result.row("gut");
    assertEquals(
      [row["sample_type"], row["clinic_phlebotomy_cost"]],
      ["Stool", null],
    );
    assertEquals(result.log["status"], "success");
  },
);

Deno.test(
  "one absurd Medical Diagnosis price is left for a person",
  async () => {
    const ids = ["a", "b", "c"];
    const result = await run(
      ids.map((slug) => ({
        slug,
        markers: ["Ferritin"],
        extra: { price: 90 },
      })),
      Object.fromEntries(
        ids.map((slug) => [
          slug,
          productPage(
            slug,
            ["Ferritin"],
            "instock",
            slug === "b" ? "9000.00" : "95.00",
          ),
        ]),
      ),
    );
    assertEquals(
      ids.map((id) => result.row(id)["price"]),
      [95, 90, 95],
    );
    const items = (result.log["metadata"] as FakeRow)[
      "review_items"
    ] as FakeRow[];
    assertEquals(
      items.flatMap((item) =>
        item["kind"] === "price" ? [item["test_id"]] : [],
      ),
      [result.row("b")["id"]],
    );
  },
);
