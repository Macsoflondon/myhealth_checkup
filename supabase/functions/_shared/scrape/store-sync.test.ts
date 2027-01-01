import { assertEquals } from "jsr:@std/assert@1.0.19";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  fakeDatabase,
  type FakeRow,
  withFakeNetwork,
} from "../testing/fake-database.ts";
import { STORES } from "./store-products.ts";
import { runStoreSync } from "./store-sync.ts";

const HUB = [
  { id: "h1", name: "Amylase", synonyms: [], status: "active" },
  { id: "h2", name: "Free T3", synonyms: [], status: "active" },
  { id: "h3", name: "Total T3", synonyms: ["T3"], status: "active" },
];

async function run(
  providerId: "medichecks" | "clinilabs" | "london-health-company",
  products: FakeRow[],
  rows: FakeRow[],
  options: {
    page?: number;
    lastPage?: number;
    changes?: FakeRow[];
    /** Earlier runs in the log. */
    runs?: FakeRow[];
    /** Answers the feed request instead of the products. */
    feed?: () => Response;
    /** The database's error code for an update it refuses. */
    refuse?: (table: string, patch: FakeRow) => string | null;
    dry?: boolean;
    /** Product pages by handle: a text, or the status the shop answers. */
    pages?: Record<string, string | number>;
    /** Where the shop sends the address of a product, by its handle. */
    redirects?: Record<string, string>;
    asked?: string[];
  } = {},
) {
  const database = fakeDatabase(
    {
      provider_tests: rows,
      biomarker_hub: HUB,
      product_change_log: options.changes ?? [],
      scrape_runs: options.runs ?? [],
    },
    options.refuse ? { refuse: options.refuse } : {},
  );
  const productPage = (url: string): Response | null => {
    const handle = url.split("/products/")[1];
    const page = handle ? options.pages?.[handle] : undefined;
    if (!handle || page === undefined) return null;
    options.asked?.push(handle);
    const response =
      typeof page === "string"
        ? new Response(page)
        : new Response("", { status: page });
    const landed = options.redirects?.[handle];
    if (landed) Object.defineProperty(response, "url", { value: landed });
    return response;
  };
  const result = await withFakeNetwork(
    database,
    (request) =>
      new URL(request.url).pathname === "/products.json"
        ? (options.feed?.() ?? Response.json({ products }))
        : new URL(request.url).pathname === "/robots.txt"
          ? new Response("", { status: 404 })
          : productPage(request.url),
    () =>
      runStoreSync({
        db: createClient("https://database.test", "test-only-key"),
        providerId,
        store: STORES[providerId]!,
        functionName: "test",
        userAgent: "test",
        page: options.page ?? null,
        ...(options.lastPage ? { lastPage: options.lastPage } : {}),
        dry: options.dry ?? false,
        pageGapMs: 0,
      }),
  );
  const log = database.tables["scrape_runs"]?.at(-1) ?? {};
  return {
    ...result,
    database,
    log,
    metadata: (log["metadata"] ?? {}) as FakeRow,
    row: (id: string) => rows.find((row) => row["id"] === id) ?? {},
    named: (name: string) => rows.find((row) => row["test_name"] === name),
  };
}

const medichecks = (handle: string, tags: string[], extra: FakeRow = {}) => ({
  handle,
  title: handle,
  product_type: "Tests",
  tags,
  body_html: "<p>Our own words.</p>",
  variants: [{ title: "Default Title", price: "49.00", available: true }],
  images: [],
  ...extra,
});
const mainOf = (words: string) =>
  `<html><body><main id="MainContent"><h1>Test</h1><p>${words}</p></main></body></html>`;
const REVIEWED =
  '<html><body><main id="MainContent"><h1>Test</h1><ul><li>Bespoke doctor’s report</li><li>Free delivery</li></ul></main></body></html>';
const KIT = "collection_method_blood_delivery";
const OWN = "collection_method_blood_pro";
const CLINIC = "collection_method_blood_in-store";
const NURSE = "collection_method_blood_nurse-visit";
const BLOOD = "info_sample_blood_sample";
const stored = (id: string, provider: string, extra: FakeRow = {}) => ({
  id,
  provider_id: provider,
  test_name: id,
  url: `${provider === "clinilabs" ? "https://www.clinilabs.co.uk" : "https://www.medichecks.com"}/products/${id}`,
  price: 49,
  is_active: true,
  biomarker_count: 2,
  biomarkers_list: ["A", "B"],
  sample_type: "Blood",
  image_url: "https://database.test/kept.webp",
  ...extra,
});

Deno.test(
  "Medichecks: tags give the routes, fees, count, time and stock",
  async () => {
    const result = await run(
      "medichecks",
      [
        medichecks("all", [
          KIT,
          OWN,
          CLINIC,
          NURSE,
          BLOOD,
          "info_biomarkers_2",
          "info_results_4",
        ]),
        medichecks("own", [OWN, CLINIC, NURSE, BLOOD, "info_biomarkers_3"]),
        medichecks(
          "clinic",
          [CLINIC, "info_sample_urine_sample", "info_biomarkers_2"],
          {
            variants: [
              { title: "Default Title", price: "30.00", available: false },
            ],
          },
        ),
        medichecks("saliva", [
          "collection_method_saliva",
          "info_sample_saliva_sample",
        ]),
        medichecks("untagged", ["mot"]),
        { ...medichecks("clinic-visit-leeds", []), product_type: "Clinic" },
      ],
      ["all", "own", "clinic", "saliva", "untagged"].map((id) =>
        stored(id, "medichecks", {
          clinic_phlebotomy_cost: 12,
          home_kit_available: false,
        }),
      ),
      { page: 2 },
    );
    const summary = (id: string) => {
      const row = result.row(id);
      return [
        row["home_kit_available"],
        row["clinic_visit_available"],
        row["home_phlebotomy_option"],
        row["clinic_phlebotomy_cost"],
        row["home_phlebotomy_cost"],
        row["collection_fee_type"],
        row["collection_fee_amount"],
        row["collection_fee"],
        row["phlebotomy_included"],
        row["total_expected_cost"],
        row["sample_type"],
      ];
    };
    // Medichecks' fee rules carry the fee type, so none is stored on a test.
    // No total is sent either: the database works it out when it stores the row.
    assertEquals(summary("all"), [
      true,
      true,
      true,
      35,
      59,
      undefined,
      undefined,
      0,
      true,
      undefined,
      "Finger-prick or venous",
    ]);
    assertEquals(summary("own"), [
      false,
      true,
      true,
      35,
      59,
      undefined,
      undefined,
      0,
      true,
      undefined,
      "Venous",
    ]);
    assertEquals(summary("clinic"), [
      false,
      true,
      false,
      35,
      null,
      undefined,
      undefined,
      35,
      false,
      undefined,
      "Urine",
    ]);
    assertEquals(summary("saliva").slice(0, 5), [
      true,
      false,
      false,
      null,
      null,
    ]);
    assertEquals(result.row("saliva")["sample_type"], "Saliva");
    // Tags that name no route leave the stored collection columns alone.
    assertEquals(summary("untagged").slice(0, 4), [
      false,
      undefined,
      undefined,
      12,
    ]);
    assertEquals(
      result.row("all")["turnaround_days_text"],
      "Results in 4 working days (estimated)",
    );
    assertEquals(result.row("clinic")["in_stock"], false);
    assertEquals(result.row("all")["in_stock"], true);
    assertEquals(result.log["status"], "success");
    // A run that did its work answers 200 and carries no error sentence.
    assertEquals([result.httpStatus, "error" in result.body], [200, false]);
    assertEquals(result.log["tests_seen"], 5);
    const check = result.metadata["biomarker_check"] as FakeRow;
    assertEquals(
      [check["part"], check["match"], check["differ"], check["unreadable"]],
      [2, 2, 1, 2],
    );
    const kinds = (result.metadata["review_items"] as FakeRow[]).map(
      (item) => item["kind"],
    );
    assertEquals(kinds.includes("stock"), true);
    const differs = (result.metadata["review_items"] as FakeRow[]).find(
      (item) => item["kind"] === "biomarkers",
    );
    assertEquals(
      [
        differs?.["provider"],
        differs?.["provider_count"],
        differs?.["stored_count"],
      ],
      [null, 3, 2],
    );
    // The count is the number the tag states, and our two names stay.
    assertEquals(result.row("own")["biomarker_count"], 3);
    assertEquals(result.row("own")["biomarkers_list"], ["A", "B"]);
  },
);

Deno.test(
  "Medichecks: a feed whose tags stop naming the routes is not a success and blanks nothing",
  async () => {
    const result = await run(
      "medichecks",
      ["a", "b"].map((id) => medichecks(id, ["renamed_tag"])),
      ["a", "b"].map((id) =>
        stored(id, "medichecks", {
          home_kit_available: true,
          clinic_phlebotomy_cost: 35,
        }),
      ),
      { page: 1 },
    );
    assertEquals(result.log["status"], "partial");
    assertEquals(
      [
        result.row("a")["home_kit_available"],
        result.row("a")["clinic_phlebotomy_cost"],
      ],
      [true, 35],
    );
  },
);

Deno.test(
  "Medichecks: a page of clinics is a success, an empty page is not",
  async () => {
    const clinics = await run(
      "medichecks",
      [{ ...medichecks("clinic-visit-leeds", []), product_type: "Clinic" }],
      [stored("a", "medichecks")],
      { page: 3 },
    );
    assertEquals(
      [clinics.log["status"], clinics.log["tests_seen"]],
      ["success", 0],
    );
    assertEquals("last_validated_at" in clinics.row("a"), false);
    assertEquals(
      (await run("medichecks", [], [stored("a", "medichecks")], { page: 3 }))
        .log["status"],
      "partial",
    );
    assertEquals(
      (await run("medichecks", [], [stored("a", "medichecks")], { page: 1 }))
        .log["status"],
      "error",
    );
  },
);

Deno.test(
  "Medichecks: a feed page far shorter than its last good run is not a success",
  async () => {
    const HOUR = 3_600_000;
    const earlier = (
      page: number,
      feed_products: number,
      hours: number,
      extra: FakeRow = {},
    ) => ({
      provider_id: "medichecks",
      scraper_function: "test",
      status: "success",
      started_at: new Date(Date.now() - hours * HOUR).toISOString(),
      metadata: { page, feed_products },
      ...extra,
    });
    // One test we list and, as in the shop, clinic visits for the rest.
    const page = (size: number, runs: FakeRow[]) =>
      run(
        "medichecks",
        [
          medichecks("on-it", [KIT, BLOOD, "info_biomarkers_2"]),
          ...Array.from({ length: size - 1 }, (_, i) => ({
            ...medichecks(`clinic-visit-${i}`, []),
            product_type: "Clinic",
          })),
        ],
        ["on-it", "cut-off"].map((id) => stored(id, "medichecks")),
        { page: 2, runs },
      );
    const short = await page(120, [earlier(2, 250, 6)]);
    assertEquals(short.log["status"], "partial");
    assertEquals(short.log["errors"], [
      {
        message:
          "page 2 of the product feed has 120 products, its last good run had 250",
      },
    ]);
    // What was read is still refreshed, and what was not is left alone.
    assertEquals("last_validated_at" in short.row("on-it"), true);
    assertEquals("last_validated_at" in short.row("cut-off"), false);

    for (const [size, runs, why] of [
      [188, [earlier(2, 250, 6)], "a quarter fewer is a shop that sells less"],
      [40, [earlier(2, 85, 6)], "the last page is short, and shrinks first"],
      [120, [earlier(1, 250, 6)], "another page's size says nothing"],
      [120, [earlier(2, 250, 6, { status: "partial" })], "not a good run"],
      [120, [earlier(2, 250, 24 * 8)], "after a week it is the new size"],
      [120, [earlier(2, 250, 6, { metadata: { page: 2 } })], "an older log"],
      [120, [], "nothing to compare with"],
    ] as const)
      assertEquals((await page(size, [...runs])).log["status"], "success", why);
  },
);

Deno.test(
  "a job that reads one feed page matches by address, and never lists a product twice",
  async () => {
    // "ferritin" is on another page. This page holds a new product with its name.
    const sameName = medichecks("ferritin-2", [KIT, BLOOD], {
      title: "Ferritin  Blood Test",
      variants: [{ title: "Default Title", price: "99.00", available: true }],
    });
    const rows = () => [
      stored("ferritin", "medichecks", { test_name: "Ferritin Blood Test" }),
    ];
    const paged = await run("medichecks", [sameName], rows(), { page: 2 });
    assertEquals(
      [paged.row("ferritin")["price"], paged.row("ferritin")["url"]],
      [49, "https://www.medichecks.com/products/ferritin"],
    );
    assertEquals(paged.database.tables["provider_tests"]?.length, 1);
    assertEquals(
      (paged.metadata["review_items"] as FakeRow[]).map((item) => [
        item["message"],
        item["test_id"],
      ]),
      [
        [
          "The provider sells a product with the name of this test at another address.",
          "ferritin",
        ],
      ],
    );

    // Once the old listing is hidden, the test comes back at its new address.
    const hidden = [{ ...rows()[0], is_active: false }];
    const back = await run("medichecks", [sameName], hidden, {
      page: 2,
      changes: [
        {
          provider_id: "medichecks",
          provider_test_id: "ferritin",
          change_type: "delisted_auto",
          created_at: "2026-12-28T00:00:00Z",
        },
      ],
    });
    assertEquals(
      [back.row("ferritin")["is_active"], back.row("ferritin")["url"]],
      [true, "https://www.medichecks.com/products/ferritin-2"],
    );
  },
);

Deno.test(
  "a shop that does not answer in time is an error that says so",
  async () => {
    const result = await run("medichecks", [], [stored("a", "medichecks")], {
      page: 1,
      feed: () => {
        throw new DOMException("signal timed out", "TimeoutError");
      },
    });
    assertEquals(result.log["status"], "error");
    assertEquals(result.log["errors"], [
      {
        message:
          "product feed: the shop gave no answer in 20 seconds, and our own copy of the feed is over two hours old",
      },
    ]);
    // The caller hears it too: an error status and the same sentence.
    assertEquals(result.httpStatus, 502);
    assertEquals(
      result.body["error"],
      "The run failed: product feed: the shop gave no answer in 20 seconds, and our own copy of the feed is over two hours old.",
    );
  },
);

Deno.test(
  "a feed whose prices are in another unit writes none and adds nothing",
  async () => {
    const ids = ["a", "b", "c", "d", "e"];
    const tags = [KIT, BLOOD, "info_biomarkers_2"];
    const at = (id: string, price: string) =>
      medichecks(id, tags, {
        variants: [{ title: "Default Title", price, available: true }],
      });
    const rows = () => ids.map((id) => stored(id, "medichecks"));
    const pence = await run(
      "medichecks",
      [...ids, "new"].map((id) => at(id, "4900.00")),
      rows(),
      { page: 1 },
    );
    assertEquals(
      ids.map((id) => pence.row(id)["price"]),
      [49, 49, 49, 49, 49],
    );
    assertEquals([pence.status, pence.named("new")], ["partial", undefined]);
    assertEquals(
      (pence.log["errors"] as FakeRow[]).map((error) => error["message"]),
      [
        "5 of 5 prices are over 3 times higher or lower than the ones we hold: their format may have changed, so no price was written and no test was added",
      ],
    );
    // Not read, so not marked as checked either.
    assertEquals("last_validated_at" in pence.row("a"), false);
    // A price that looks right in such a run is not written either.
    const mixed = await run(
      "medichecks",
      ids.map((id) => at(id, id === "a" ? "60.00" : "4900.00")),
      rows(),
      { page: 1 },
    );
    assertEquals(
      ids.map((id) => mixed.row(id)["price"]),
      [49, 49, 49, 49, 49],
    );
    // A page of the feed that holds none of ours has no price to compare. A
    // new test far from every stored price waits for a person.
    const later = await run(
      "medichecks",
      [at("dear", "4900.00"), at("usual", "79.00")],
      rows(),
      { page: 3 },
    );
    const names = (key: string) =>
      (later.log["metadata"] as Record<string, FakeRow[]>)[key]?.map((item) =>
        String(item["url"] ?? "")
          .split("/")
          .pop(),
      );
    assertEquals([later.status, names("added")], ["success", ["usual"]]);
    assertEquals(
      (later.log["metadata"] as Record<string, FakeRow[]>)["review_items"]
        ?.filter((item) => item["kind"] === "price")
        .map((item) => item["message"]),
      [
        "Not added at £4900: its price is far from every price we hold for this provider, and no listed test was read beside it to check the format.",
      ],
    );
    // Half price on everything is a sale, and one test can change its form.
    const sale = await run(
      "medichecks",
      ids.map((id) => at(id, id === "a" ? "4.90" : "24.50")),
      rows(),
      { page: 1 },
    );
    assertEquals(
      [sale.status, sale.row("a")["price"], sale.row("b")["price"]],
      ["success", 4.9, 24.5],
    );
  },
);

const clinilabs = (handle: string, type: string, extra: FakeRow = {}) => ({
  handle,
  title: `${handle} Blood Test`,
  product_type: type,
  tags: [],
  body_html: "<p>Our own words.</p>",
  variants: [{ title: "Default Title", price: "39.00", available: true }],
  ...extra,
});

Deno.test(
  "Clinilabs: a single marker fills an empty list, a different one is reported, the rest say why not",
  async () => {
    const result = await run(
      "clinilabs",
      [
        clinilabs("amylase", "Single Marker", { title: "Amylase Blood Test" }),
        clinilabs("t3", "Single Marker", { title: "T3 Blood Test" }),
        clinilabs("well-man", "Panel"),
      ],
      [
        stored("amylase", "clinilabs", {
          biomarkers_list: [],
          biomarker_count: null,
        }),
        stored("t3", "clinilabs", {
          biomarkers_list: ["Free T3"],
          biomarker_count: 1,
        }),
        stored("well-man", "clinilabs", { category: "Panel" }),
      ],
    );
    assertEquals(
      [
        result.row("amylase")["biomarkers_list"],
        result.row("amylase")["biomarker_count"],
      ],
      [["Amylase"], 1],
    );
    assertEquals(result.row("t3")["biomarkers_list"], ["Free T3"]);
    const check = result.metadata["biomarker_check"] as FakeRow;
    assertEquals(
      [check["filled"], check["differ"], check["unreadable"]],
      [1, 1, 1],
    );
    // Its feed says nothing about collection, and a category is never written.
    const patch = result.database.writes.find((write) =>
      write.ids.includes("well-man"),
    );
    for (const column of [
      "home_kit_available",
      "clinic_phlebotomy_cost",
      "category",
      "is_active",
    ])
      assertEquals(column in (patch?.body ?? {}), false, column);
  },
);

Deno.test(
  "Clinilabs: a new test is a clinic test, and a person's switch-off stands",
  async () => {
    const result = await run(
      "clinilabs",
      [
        clinilabs("listed", "Panel"),
        clinilabs("new", "Panel"),
        clinilabs("off", "Panel"),
        clinilabs("draw", "Service", {
          title: "Phlebotomy (Venous draw) at clinic",
        }),
        clinilabs("card", "giftcard", { title: "Gift Card" }),
      ],
      [
        stored("listed", "clinilabs"),
        stored("off", "clinilabs", { is_active: false }),
      ],
    );
    const added = result.named("new Blood Test") ?? {};
    assertEquals(
      [
        added["home_kit_available"],
        added["clinic_visit_available"],
        added["home_phlebotomy_option"],
        added["clinic_phlebotomy_cost"],
        added["source_section"],
        added["biomarkers_not_stated"],
      ],
      [false, true, false, null, "panel", true],
    );
    assertEquals("category" in added, false);
    // The old sync switched every product in the feed back on, every six hours.
    assertEquals(result.row("off")["is_active"], false);
    assertEquals(result.database.tables["provider_tests"]?.length, 3);
  },
);

Deno.test(
  "Clinilabs: a new test takes the sample its title names, and only then",
  async () => {
    const titles: Array<[string, string | null]> = [
      ["Urine Analysis and Culture Test", "Urine"],
      ["Quantitative Faecal Immunochemical Test (qFIT)", "Stool"],
      ["Stool Culture", "Stool"],
      ["Salivary Cortisol Test", "Saliva"],
      ["Throat Swab Culture", "Swab"],
      ["Urea Blood Test", null],
      ["Blood and Urine Kidney Check", null],
      ["Urine or Swab STI Test", null],
    ];
    const result = await run(
      "clinilabs",
      [
        clinilabs("listed", "Panel"),
        ...titles.map(([title], index) =>
          clinilabs(`new-${index}`, "Panel", { title }),
        ),
      ],
      [stored("listed", "clinilabs", { sample_type: "Venous blood" })],
    );
    assertEquals(
      titles.map(([title]) => [title, result.named(title)?.["sample_type"]]),
      titles,
    );
    // The listed test's own wording stands.
    assertEquals(result.row("listed")["sample_type"], "Venous blood");
  },
);

Deno.test(
  "Clinilabs: an empty feed is an error run and writes nothing",
  async () => {
    const result = await run("clinilabs", [], [stored("listed", "clinilabs")]);
    assertEquals(result.log["status"], "error");
    assertEquals(result.log["errors"], [
      { message: "Shopify product feed empty" },
    ]);
    assertEquals(result.body["ok"], false);
    assertEquals(
      result.database.writes.every((write) => write.table === "scrape_runs"),
      true,
    );
  },
);

Deno.test(
  "a title rule keeps a product out but never drops a test that is listed",
  async () => {
    const renamed = clinilabs("listed", "Panel", {
      title: "Well Man Test with Consultation",
    });
    const result = await run(
      "clinilabs",
      [renamed, clinilabs("other", "Panel", { title: "GP Consultation" })],
      [stored("listed", "clinilabs")],
    );
    assertEquals(result.row("listed")["price"], 39);
    assertEquals(typeof result.row("listed")["last_validated_at"], "string");
    assertEquals(result.log["status"], "success");
    assertEquals(result.database.tables["provider_tests"]?.length, 1);
    const items = result.metadata["review_items"] as FakeRow[];
    assertEquals(
      items.some((item) =>
        String(item["message"]).startsWith(
          "The provider now describes this as a service",
        ),
      ),
      true,
    );
  },
);

Deno.test(
  "no total is sent: the database works it out for the test and for its history row",
  async () => {
    const result = await run(
      "medichecks",
      [
        medichecks("moved", [KIT, BLOOD], {
          variants: [
            { title: "Default Title", price: "59.00", available: true },
          ],
        }),
      ],
      [stored("moved", "medichecks", { total_expected_cost: 49 })],
    );
    const tests = result.database.writes.filter(
      (write) => write.table === "provider_tests",
    );
    const history = result.database.writes.filter(
      (write) => write.table === "provider_test_history",
    );
    assertEquals(tests.length > 0, true);
    for (const write of [...tests, ...history])
      assertEquals("total_expected_cost" in write.body, false, write.table);
    // The stored total is left for the database to replace.
    assertEquals(result.row("moved")["total_expected_cost"], 49);
    assertEquals(
      history.map((write) => [
        write.body["provider_test_id"],
        write.body["price"],
      ]),
      [["moved", 59]],
    );
  },
);

Deno.test(
  "an unchanged feed writes one stamp, no history row, and counts unchanged",
  async () => {
    const feed = [
      medichecks("a", [KIT, BLOOD, "info_biomarkers_2", "info_results_4"]),
      medichecks("b", [OWN, CLINIC, BLOOD, "info_biomarkers_2"]),
    ];
    const rows = ["a", "b"].map((id) => stored(id, "medichecks"));
    const first = await run("medichecks", feed, rows, { page: 1 });
    assertEquals(
      [first.log["tests_updated"], first.log["tests_unchanged"]],
      [2, 0],
    );
    // As the database gives numeric columns back.
    for (const row of rows) Object.assign(row, { price: "49.00" });
    const again = await run("medichecks", feed, rows, { page: 1 });
    assertEquals(
      [
        again.log["tests_seen"],
        again.log["tests_updated"],
        again.log["tests_unchanged"],
      ],
      [2, 0, 2],
    );
    const writes = again.database.writes.filter(({ table }) =>
      table.startsWith("provider_test"),
    );
    assertEquals(
      writes.map(({ table, ids, body }) => [table, ids, Object.keys(body)]),
      [["provider_tests", ["a", "b"], ["last_validated_at"]]],
    );
    // One price moves: that test is written, and only it has a history row.
    const [a, b] = feed;
    const moved = await run(
      "medichecks",
      [
        { ...a!, variants: [{ title: "x", price: "45.00", available: true }] },
        b!,
      ],
      rows,
      { page: 1 },
    );
    assertEquals(
      [moved.log["tests_updated"], moved.log["tests_unchanged"]],
      [1, 1],
    );
    const update = moved.database.writes.find(({ ids }) => ids[0] === "a");
    assertEquals(Object.keys(update?.body ?? {}).sort(), [
      "base_price",
      "last_validated_at",
      "price",
    ]);
    assertEquals(
      (moved.database.tables["provider_test_history"] ?? []).map((row) => [
        row["provider_test_id"],
        row["price"],
      ]),
      [["a", 45]],
    );
  },
);

const goodPage = (page: number, extra: FakeRow = {}) => ({
  provider_id: "medichecks",
  scraper_function: "test",
  status: "success",
  started_at: new Date(Date.now() - 6 * 3_600_000).toISOString(),
  tests_seen: 177,
  metadata: { page, feed_products: 2 },
  ...extra,
});

Deno.test(
  "a page that held our tests and now matches none is not a success",
  async () => {
    const feed = [
      medichecks("new-address-1", [KIT]),
      medichecks("new-address-2", [KIT]),
    ];
    const status = async (runs: FakeRow[]) =>
      (
        await run("medichecks", feed, [stored("a", "medichecks")], {
          page: 2,
          runs,
        })
      ).log;
    const log = await status([goodPage(2)]);
    assertEquals(log["status"], "partial");
    assertEquals(
      (log["errors"] as FakeRow[])[0]?.["message"],
      "page 2 of the product feed holds none of our tests, its last good run found 177",
    );
    // Page 3 of Medichecks lists clinic visits only, on every run.
    for (const earlier of [
      goodPage(2, { tests_seen: 0 }),
      goodPage(2, { tests_seen: 3 }),
      goodPage(1),
      goodPage(2, { started_at: "2026-01-01T00:00:00Z" }),
    ])
      assertEquals((await status([earlier]))["status"], "success");
  },
);

Deno.test(
  "a full last page may have a further page that no job reads",
  async () => {
    const full = Array.from({ length: 250 }, (_, i) => ({
      ...medichecks(`clinic-visit-${i}`, []),
      product_type: "Clinic",
    }));
    const status = async (page: number, products: FakeRow[]) =>
      (
        await run("medichecks", products, [stored("a", "medichecks")], {
          page,
          lastPage: 3,
        })
      ).log;
    assertEquals((await status(2, full))["status"], "success");
    assertEquals((await status(3, full.slice(1)))["status"], "success");
    const last = await status(3, full);
    assertEquals(last["status"], "partial");
    assertEquals(last["errors"], [
      {
        message:
          "page 3 of the product feed is full, so there may be a further page that no job reads",
      },
    ]);
  },
);

Deno.test(
  "a listed test without a price is not for sale: a review item, no fault",
  async () => {
    const rows = ["a", "b"].map((id) => stored(id, "medichecks"));
    const result = await run(
      "medichecks",
      [
        medichecks("a", [KIT, BLOOD]),
        medichecks("b", [KIT, BLOOD], {
          variants: [{ title: "x", price: "0.00" }],
        }),
      ],
      rows,
      { page: 1 },
    );
    assertEquals([result.log["status"], result.log["errors"]], ["success", []]);
    assertEquals(
      [result.row("b")["price"], "last_validated_at" in result.row("b")],
      [49, false],
    );
    assertEquals(
      (result.metadata["review_items"] as FakeRow[]).some(
        (item) => item["kind"] === "listing" && item["test_id"] === "b",
      ),
      true,
    );
  },
);

Deno.test("a catalogue read that came back full adds nothing", async () => {
  const rows = Array.from({ length: 1000 }, (_, i) =>
    stored(`t${i}`, "clinilabs", { is_active: i < 2 }),
  );
  const result = await run(
    "clinilabs",
    ["t0", "t1", "brand-new"].map((handle) => ({
      ...medichecks(handle, []),
      product_type: "Blood tests",
    })),
    rows,
  );
  assertEquals([result.log["status"], result.log["tests_new"]], ["partial", 0]);
  assertEquals(result.named("brand-new"), undefined);
});

Deno.test(
  "robots.txt that closes the feed ends the run as an error",
  async () => {
    const database = fakeDatabase({
      provider_tests: [stored("a", "clinilabs")],
    });
    const asked: string[] = [];
    const result = await withFakeNetwork(
      database,
      (request) => {
        asked.push(new URL(request.url).pathname);
        return new Response("User-agent: *\nDisallow: /products.json");
      },
      () =>
        runStoreSync({
          db: createClient("https://database.test", "test-only-key"),
          providerId: "clinilabs",
          store: STORES["clinilabs"]!,
          functionName: "test",
          userAgent: "test",
          page: null,
          dry: false,
        }),
    );
    assertEquals(
      [result.status, result.httpStatus, asked],
      ["error", 502, ["/robots.txt"]],
    );
  },
);

Deno.test(
  "a clinician review is stored as the feed states it: stated, denied or not stated",
  async () => {
    const product = (handle: string, words: string) => ({
      handle,
      title: handle,
      product_type: "Blood Test",
      tags: [],
      body_html: `<p>${words}</p>`,
      variants: [{ title: "Default Title", price: "49.00", available: true }],
      images: [],
    });
    const rows = [
      // Claimed by the old column default; this feed states nothing.
      stored("silent", "clinilabs", { gp_review_included: true }),
      stored("stated", "clinilabs", { gp_review_included: null }),
      stored("denied", "clinilabs", { gp_review_included: true }),
      stored("kept", "clinilabs", { gp_review_included: true }),
    ];
    const products = [
      product("silent", "Checks your iron. No GP referral is needed."),
      product("stated", "Every result is reviewed by a doctor."),
      product(
        "denied",
        "A wellness readout. It does not include a doctor review.",
      ),
      product("kept", "Results come with a GP report."),
    ];
    const first = await run("clinilabs", products, rows);
    assertEquals(
      ["silent", "stated", "denied", "kept"].map(
        (id) => first.row(id)["gp_review_included"],
      ),
      [null, true, false, true],
    );
    // What was read is what is stored, so the next run writes no test.
    const again = await run("clinilabs", products, rows);
    assertEquals(
      [again.log["tests_updated"], again.log["tests_unchanged"]],
      [0, 4],
    );
  },
);

Deno.test(
  "Medichecks: a stored review stays until its page, which states it, says otherwise",
  async () => {
    const go = (page: string | number) =>
      run(
        "medichecks",
        [medichecks("thyroid", [KIT, BLOOD, "info_biomarkers_2"])],
        [stored("thyroid", "medichecks", { gp_review_included: true })],
        { page: 1, pages: { thyroid: page } },
      );
    // The feed never says it, so its silence empties nothing.
    const unread = await go(404);
    assertEquals(unread.row("thyroid")["gp_review_included"], true);
    const silent = await go(mainOf("Measures two markers."));
    assertEquals(silent.row("thyroid")["gp_review_included"], null);
  },
);

Deno.test(
  "a stored description the feed does not give is removed, unless the feed describes almost nothing",
  async () => {
    const product = (handle: string, body: string) => ({
      handle,
      title: handle,
      product_type: "Blood Test",
      tags: [],
      body_html: body,
      variants: [{ title: "Default Title", price: "49.00", available: true }],
      images: [],
    });
    const about = (id: string) => ({
      description: `About ${id}, in the provider's words.`,
      description_scraped: `About ${id}, in the provider's words.`,
      description_source: "scraped_verbatim",
    });
    const catalogue = () => [
      ...["a", "b", "c", "d"].map((id) => stored(id, "clinilabs", about(id))),
      // Nobody at the provider wrote this: four Clinilabs tests held such a line.
      stored("bare", "clinilabs", {
        description: "bare from Clinilabs.",
        description_scraped: null,
        description_source: null,
      }),
    ];
    const feed = ["a", "b", "c", "d"].map((id) =>
      product(id, `<p>About ${id}, in the provider&#39;s words.</p>`),
    );
    const result = await run(
      "clinilabs",
      [...feed, product("bare", "")],
      catalogue(),
    );
    const bare = result.row("bare");
    assertEquals(
      [
        bare["description"],
        bare["description_scraped"],
        bare["description_source"],
      ],
      [null, null, null],
    );
    assertEquals(
      result.row("a")["description"],
      "About a, in the provider's words.",
    );
    assertEquals(result.metadata["without_description"], 1);
    assertEquals(
      (result.metadata["review_items"] as FakeRow[]).map((item) => [
        item["test_id"],
        item["message"],
      ]),
      [
        [
          "bare",
          "The provider gives no description of this test, so the stored one was removed.",
        ],
      ],
    );
    assertEquals(result.log["status"], "success");

    // A feed that suddenly describes one test in five has changed its format.
    const doubted = await run(
      "clinilabs",
      [feed[0]!, ...["b", "c", "d", "bare"].map((id) => product(id, ""))],
      catalogue(),
    );
    assertEquals(
      ["b", "c", "d", "bare"].map((id) => doubted.row(id)["description"]),
      [
        "About b, in the provider's words.",
        "About c, in the provider's words.",
        "About d, in the provider's words.",
        "bare from Clinilabs.",
      ],
    );
    assertEquals(doubted.log["status"], "partial");
    assertEquals(
      (doubted.log["errors"] as FakeRow[]).some((error) =>
        String(error["message"]).includes("no stored description was removed"),
      ),
      true,
    );
    // A review and a number of foods come from the same text, and stay too.
    const emptied = await run(
      "clinilabs",
      ["a", "b", "c", "d", "bare"].map((id) => product(id, "")),
      catalogue().map((row) => ({ ...row, gp_review_included: true })),
    );
    assertEquals(
      ["a", "b", "c", "d"].map((id) => emptied.row(id)["gp_review_included"]),
      [true, true, true, true],
    );
  },
);

Deno.test(
  "the was price is written from the feed, and one the feed does not show is removed",
  async () => {
    const product = (
      handle: string,
      price: string,
      compare: string | null,
    ) => ({
      handle,
      title: handle,
      product_type: "Blood Test",
      tags: [],
      body_html: "<p>The provider's own words about this test.</p>",
      variants: [
        {
          title: "Default Title",
          price,
          compare_at_price: compare,
          available: true,
        },
      ],
      images: [],
    });
    const rows = [
      // Missing: the feed has held 135 beside 99 and nothing was stored.
      stored("missing", "clinilabs", { price: 99, original_price: null }),
      // Stale: the provider ended the offer, the stored was price stayed.
      stored("stale", "clinilabs", {
        price: 39,
        original_price: 55,
        was_price: 55,
      }),
      // Equal to the price: no reduction at all.
      stored("equal", "clinilabs", { price: 89, original_price: 89 }),
      stored("below", "clinilabs", { price: 89, original_price: null }),
      stored("right", "clinilabs", {
        price: 35,
        original_price: 45,
        was_price: 45,
      }),
    ];
    const feed = [
      product("missing", "99.00", "135.00"),
      product("stale", "39.00", null),
      product("equal", "89.00", "89.00"),
      product("below", "89.00", "79.00"),
      product("right", "35.00", "45.00"),
    ];
    const first = await run("clinilabs", feed, rows);
    assertEquals(
      ["missing", "stale", "equal", "below", "right"].map((id) => [
        first.row(id)["original_price"],
        first.row(id)["was_price"],
      ]),
      [
        [135, 135],
        [null, null],
        [null, null],
        [null, null],
        [45, 45],
      ],
    );
    // No price moved, so no history row is written for a was price.
    assertEquals(first.database.tables["provider_test_history"] ?? [], []);
    const again = await run("clinilabs", feed, rows);
    assertEquals(
      [again.log["tests_updated"], again.log["tests_unchanged"]],
      [0, 5],
    );
  },
);

const renamedFeed = [
  medichecks("mot", [KIT], { title: "Essential Health Check" }),
  medichecks("same", [KIT], { title: "Women’s  Hormones" }),
  medichecks("card", [KIT], { title: "Iron Gift Card" }),
];
const renamedRows = () => [
  stored("mot", "medichecks", { test_name: "Essential Health MOT" }),
  stored("same", "medichecks", { test_name: "Women's Hormones" }),
  stored("card", "medichecks", { test_name: "Iron" }),
];
const nameWrites = (result: Awaited<ReturnType<typeof run>>) =>
  result.database.writes
    .filter(({ method, body }) => method === "PATCH" && "test_name" in body)
    .map(({ ids, body }) => [ids[0], body["test_name"]]);

Deno.test("a product the provider renamed is renamed here, once", async () => {
  const rows = renamedRows();
  const result = await run("medichecks", renamedFeed, rows);
  assertEquals(nameWrites(result), [["mot", "Essential Health Check"]]);
  assertEquals(result.metadata["renamed"], [
    {
      test_id: "mot",
      from: "Essential Health MOT",
      to: "Essential Health Check",
    },
  ]);
  // The row is the same one, at the same address.
  assertEquals(
    result.row("mot")["url"],
    "https://www.medichecks.com/products/mot",
  );
  const kept = (result.metadata["review_items"] as FakeRow[]).find(
    ({ message }) => String(message).includes("The stored name stays"),
  );
  assertEquals(
    [kept?.["test_id"], kept?.["message"]],
    [
      "card",
      'The provider now calls this test "Iron Gift Card". The stored name stays: the new one reads as a gift card.',
    ],
  );
  // Nothing is left to do: the next run writes no test.
  const again = await run("medichecks", renamedFeed, rows);
  assertEquals(nameWrites(again), []);
  assertEquals(
    [again.log["tests_updated"], again.log["tests_unchanged"]],
    [0, 3],
  );
});

Deno.test(
  "a rename alone counts as an update, and a dry run only names it",
  async () => {
    const rows = renamedRows();
    await run("medichecks", renamedFeed, rows);
    const later = [
      medichecks("mot", [KIT], { title: "Essential MOT" }),
      ...renamedFeed.slice(1),
    ];
    const dry = await run("medichecks", later, rows, { dry: true });
    assertEquals(dry.body["renamed"], [
      { test_id: "mot", from: "Essential Health Check", to: "Essential MOT" },
    ]);
    assertEquals(dry.database.writes, []);
    const result = await run("medichecks", later, rows);
    assertEquals(
      [result.log["tests_updated"], result.log["tests_unchanged"]],
      [1, 2],
    );
    assertEquals(typeof result.row("mot")["last_validated_at"], "string");
  },
);

Deno.test(
  "a name the database refuses stays out, and the price is still stored",
  async () => {
    for (const [code, reason] of [
      ["23505", "another listed test of this provider has that name"],
      ["23514", "that name is on the owner's exclusion list"],
      ["57014", null],
    ] as const) {
      const rows = [
        stored("mot", "medichecks", {
          test_name: "Essential Health MOT",
          price: 40,
        }),
      ];
      const result = await run("medichecks", renamedFeed.slice(0, 1), rows, {
        refuse: (_table, patch) => ("test_name" in patch ? code : null),
      });
      const row = result.row("mot");
      assertEquals(
        [row["test_name"], row["price"]],
        ["Essential Health MOT", 49],
      );
      assertEquals(result.metadata["renamed"], []);
      const said = (result.metadata["review_items"] as FakeRow[]).some(
        ({ message }) =>
          reason !== null && String(message).endsWith(`${reason}.`),
      );
      assertEquals(said, reason !== null);
      // Only a write that failed for no known reason is a problem of the run.
      assertEquals(
        result.log["status"],
        reason === null ? "partial" : "success",
      );
    }
  },
);

const londonKit = (handle: string, body = "<p>A kit you use at home.</p>") => ({
  handle,
  title: handle,
  product_type: "Blood Testing Kit",
  tags: [],
  body_html: body,
  variants: [{ title: "Default Title", price: "29.00", available: true }],
  images: [],
});
const londonRow = (id: string, time: string | null, extra: FakeRow = {}) => ({
  id,
  provider_id: "london-health-company",
  test_name: id,
  url: `https://londonhealthcompany.co.uk/products/${id}`,
  price: 29,
  is_active: true,
  biomarker_count: 1,
  biomarkers_list: ["Amylase"],
  image_url: "https://database.test/kept.webp",
  turnaround_days_text: time,
  turnaround_not_stated: time === null,
  ...extra,
});

Deno.test(
  "London Health Company: the page gives the result time, once a day",
  async () => {
    const products = [
      londonKit("folate"),
      londonKit("ferritin"),
      londonKit("food", "<p>Results within 7 working days.</p>"),
      londonKit("refused"),
      londonKit("silent"),
      londonKit("new-time", "<p>Results within 3 working days.</p>"),
    ];
    const rows = [
      londonRow("folate", null),
      londonRow("ferritin", "Results within 3 working days"),
      londonRow("food", "Results within 7 working days"),
      londonRow("refused", "Results in 1\u20132 working days"),
      londonRow("silent", "Results in 4 working days"),
      londonRow("new-time", null),
    ];
    const states = "<p>Results in 1\u20132 working days</p>";
    const pages = {
      folate: states,
      ferritin: states,
      food: `${states}<p>Results within 7 working days of arrival.</p>`,
      refused: 429,
      silent: "<p>A kit you use at home.</p>",
      "new-time": 500,
    };
    const asked: string[] = [];
    const first = await run("london-health-company", products, rows, {
      pages,
      asked,
    });
    const time = (id: string) => first.row(id)["turnaround_days_text"];
    assertEquals(time("folate"), "Results in 1\u20132 working days");
    assertEquals(first.row("folate")["turnaround_days"], 2);
    // The page beats an old stored time, and its own later time beats a badge.
    assertEquals(time("ferritin"), "Results in 1\u20132 working days");
    assertEquals(time("food"), "Results within 7 working days");
    // A page that was refused changes nothing. One that states none empties.
    assertEquals(time("refused"), "Results in 1\u20132 working days");
    assertEquals(time("silent"), null);
    // With no page and nothing stored, the feed's own words are used.
    assertEquals(time("new-time"), "Results within 3 working days");
    assertEquals(first.metadata["result_time_pages"], {
      asked: ["folate", "ferritin", "food", "refused", "silent", "new-time"],
      pages_read: 4,
      times_found: 3,
      pages_refused: 2,
    });
    assertEquals(first.status, "success");

    // The next run of the day asks for no page and writes nothing.
    asked.length = 0;
    const runs = [
      {
        ...first.log,
        provider_id: "london-health-company",
        scraper_function: "test",
      },
    ];
    const second = await run("london-health-company", products, rows, {
      pages,
      asked,
      runs,
    });
    assertEquals(asked, []);
    assertEquals(second.log["tests_updated"], 0);

    // A day later they are due again. A dry run never asks.
    const day = 86_400_000;
    const old = [
      { ...runs[0], started_at: new Date(Date.now() - day).toISOString() },
    ];
    await run("london-health-company", products, rows, {
      pages,
      asked,
      runs: old,
      dry: true,
    });
    assertEquals(asked, []);
    await run("london-health-company", products, rows, {
      pages,
      asked,
      runs: old,
    });
    assertEquals(asked.length, 6);
  },
);

Deno.test("no more than ten pages are read in one run", async () => {
  const ids = Array.from({ length: 12 }, (_, i) => `kit-${i}`);
  const asked: string[] = [];
  const pages = Object.fromEntries(ids.map((id) => [id, "<p>x</p>"]));
  const rows = ids.map((id) => londonRow(id, null));
  const first = await run(
    "london-health-company",
    ids.map((id) => londonKit(id)),
    rows,
    { pages, asked },
  );
  assertEquals(asked, ids.slice(0, 10));
  asked.length = 0;
  await run(
    "london-health-company",
    ids.map((id) => londonKit(id)),
    rows,
    {
      pages,
      asked,
      runs: [
        {
          ...first.log,
          provider_id: "london-health-company",
          scraper_function: "test",
        },
      ],
    },
  );
  assertEquals(asked, ids.slice(10));
});

Deno.test(
  "Clinilabs: a feed that states no result time leaves the stored one",
  async () => {
    const product = (id: string, body: string) => ({
      ...medichecks(id, []),
      product_type: "Panel",
      body_html: body,
    });
    const result = await run(
      "clinilabs",
      [
        product("kept", "<p>Our own words.</p>"),
        product("filled", "<p>With results in 5 days.</p>"),
      ],
      [
        stored("kept", "clinilabs", { turnaround_days_text: "2 Days" }),
        stored("filled", "clinilabs"),
      ],
    );
    assertEquals(result.row("kept")["turnaround_days_text"], "2 Days");
    assertEquals(result.row("filled")["turnaround_days_text"], "5 Days");
    assertEquals(result.row("filled")["turnaround_days"], 5);
  },
);

Deno.test(
  "Medichecks: a test whose tag is gone loses its time, a whole feed does not",
  async () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const tags = (id: string, timed: boolean) =>
      medichecks(id, [CLINIC, BLOOD, ...(timed ? ["info_results_4"] : [])]);
    const rows = () =>
      ids.map((id) =>
        stored(id, "medichecks", {
          turnaround_days_text: "Results in 4 working days (estimated)",
        }),
      );
    const one = await run(
      "medichecks",
      ids.map((id) => tags(id, id !== "a")),
      rows(),
    );
    assertEquals(one.row("a")["turnaround_days_text"], null);
    assertEquals(one.row("a")["turnaround_not_stated"], true);
    assertEquals(one.status, "success");
    const all = await run(
      "medichecks",
      ids.map((id) => tags(id, false)),
      rows(),
    );
    assertEquals(
      all.row("a")["turnaround_days_text"],
      "Results in 4 working days (estimated)",
    );
    assertEquals(all.status, "partial");
  },
);

Deno.test(
  "Medichecks: the collection tags say how blood is taken, and a second run agrees",
  async () => {
    const cases: Array<[string, string[], string, string | null]> = [
      [
        "either",
        [KIT, OWN, CLINIC, NURSE, BLOOD],
        "Blood",
        "Finger-prick or venous",
      ],
      ["kit", [KIT, BLOOD], "Blood", "Finger-prick"],
      ["draw", [CLINIC, BLOOD], "Blood", "Venous"],
      // A row that claimed a kit its product does not sell.
      ["no-tag", [OWN, CLINIC, NURSE], "Finger-prick or Venous", "Venous"],
      ["urine", [CLINIC, "info_sample_urine_sample"], "Urine", "Urine"],
      // No method tagged: nothing is worked out, nothing is lost.
      ["bare", [BLOOD], "Venous", "Venous"],
      ["unsaid", ["mot"], "Blood", "Blood"],
    ];
    const products = cases.map(([id, tags]) => medichecks(id, tags));
    const first = await run(
      "medichecks",
      products,
      cases.map(([id, , held]) =>
        stored(id, "medichecks", { sample_type: held }),
      ),
    );
    for (const [id, , , expected] of cases)
      assertEquals(first.row(id)["sample_type"], expected, id);
    const second = await run(
      "medichecks",
      products,
      cases.map(([id]) => first.row(id)),
    );
    assertEquals(second.log["tests_updated"], 0);
  },
);

Deno.test("a food test stores its foods, and no biomarker count", async () => {
  const kit = {
    ...londonKit(
      "food",
      "<p>Measure your IgG response to 286 foods with one blood test.</p>",
    ),
    title: "Food Intolerance Test",
  };
  const iron = londonKit("iron", "<p>Compare 40 foods rich in iron.</p>");
  const pages = { food: "<p>x</p>", iron: "<p>x</p>" };
  const none = { biomarkers_list: null, biomarker_count: null };
  const first = await run(
    "london-health-company",
    [kit, iron],
    [
      londonRow("food", null, { ...none, test_name: "Food Intolerance Test" }),
      londonRow("iron", null, { measurement_type: "biomarkers" }),
    ],
    { pages },
  );
  const facts = (id: string) =>
    ["food_count", "biomarker_count", "measurement_type"].map(
      (column) => first.row(id)[column],
    );
  assertEquals(facts("food"), [286, null, "foods"]);
  assertEquals(facts("iron"), [null, 1, "biomarkers"]);
  const second = await run(
    "london-health-company",
    [kit, iron],
    [first.row("food"), first.row("iron")],
    { pages },
  );
  assertEquals(second.log["tests_updated"], 0);
});

Deno.test(
  "pages in a shape we cannot read never empty the stored result times",
  async () => {
    const ids = ["a", "b", "c", "d"];
    const time = "Results in 1\u20132 working days";
    const result = await run(
      "london-health-company",
      ids.map((id) => londonKit(id)),
      ids.map((id) => londonRow(id, time)),
      { pages: Object.fromEntries(ids.map((id) => [id, "<p>New theme</p>"])) },
    );
    assertEquals(
      ids.map((id) => result.row(id)["turnaround_days_text"]),
      [time, time, time, time],
    );
    const log = result.metadata["result_time_pages"] as FakeRow;
    assertEquals([log["pages_read"], log["times_found"]], [4, 0]);
    assertEquals(typeof log["problem"], "string");
    assertEquals(result.status, "success");
  },
);

Deno.test(
  "Clinilabs: a page is read only where the feed states no result time",
  async () => {
    const product = (id: string, body = "<p>Our own words.</p>") => ({
      ...medichecks(id, []),
      product_type: "Panel",
      body_html: body,
    });
    const ids = ["held", "in-feed", "empty", "moved", "refused"];
    const products = ids.map((id) =>
      id === "in-feed"
        ? product(id, "<p>With results in 5 days.</p>")
        : product(id),
    );
    const rows = [
      stored("held", "clinilabs", { turnaround_days_text: "2 Days" }),
      stored("in-feed", "clinilabs", { turnaround_days_text: "5 Days" }),
      stored("empty", "clinilabs"),
      stored("moved", "clinilabs", { turnaround_days_text: "2 Days" }),
      stored("refused", "clinilabs", { turnaround_days_text: "3 Days" }),
    ];
    const pages = {
      held: "<p>Results in 2 days</p>",
      "in-feed": "<p>Results in 9 days</p>",
      empty: "<p>Results: same day, sample by 4pm</p>",
      moved: "<p>Results in 1 day</p>",
      refused: 429,
    };
    const asked: string[] = [];
    const first = await run("clinilabs", products, rows, { pages, asked });
    // The test that shows no time comes first.
    assertEquals(asked, ["empty", "held", "moved", "refused"]);
    const times = ids.map((id) => first.row(id)["turnaround_days_text"]);
    assertEquals(times, ["2 Days", "5 Days", "Same Day", "1 Day", "3 Days"]);
    assertEquals(first.metadata["result_time_pages"], {
      asked: ["empty", "held", "moved", "refused"],
      pages_read: 3,
      times_found: 3,
      pages_refused: 1,
    });
  },
);

Deno.test(
  "Clinilabs: pages that mostly read as silent never remove a stored time",
  async () => {
    const ids = ["a", "b", "c"];
    const result = await run(
      "clinilabs",
      ids.map((id) => ({ ...medichecks(id, []), product_type: "Panel" })),
      ids.map((id) =>
        stored(id, "clinilabs", { turnaround_days_text: "2 Days" }),
      ),
      {
        pages: { a: "<p>Results in 5 days</p>", b: "<p>x</p>", c: "<p>x</p>" },
      },
    );
    assertEquals(
      ids.map((id) => result.row(id)["turnaround_days_text"]),
      ["5 Days", "2 Days", "2 Days"],
    );
    const log = result.metadata["result_time_pages"] as { problem?: string };
    assertEquals(log.problem?.startsWith("1 of 3 pages read state"), true);
  },
);

/** Medichecks tests "t00", "t01"... as the feed and the catalogue hold them. */
const many = (count: number, extra: FakeRow = {}) => {
  const ids = Array.from(
    { length: count },
    (_, i) => `t${String(i).padStart(2, "0")}`,
  );
  return {
    ids,
    products: ids.map((id) =>
      medichecks(id, [KIT, BLOOD, "info_biomarkers_2"]),
    ),
    rows: (): FakeRow[] => ids.map((id) => stored(id, "medichecks", extra)),
    pages: (page: string | number) =>
      Object.fromEntries(ids.map((id) => [id, page])),
  };
};
const reviewLog = (result: { metadata: FakeRow }) =>
  result.metadata["review_pages"] as FakeRow;

Deno.test(
  "Medichecks: each page's own answer is stored, and one that is not its own is unread",
  async () => {
    const tests = many(7);
    const canonical = (handle: string) =>
      REVIEWED.replace(
        "<body>",
        `<head><link rel="canonical" href="https://www.medichecks.com/products/${handle}"></head><body>`,
      );
    const result = await run("medichecks", tests.products, tests.rows(), {
      page: 1,
      pages: {
        t00: canonical("t00"),
        t01: mainOf("Doctor's comments are not included."),
        t02: mainOf("Measures two markers."),
        // The words are there, the layout is not the shop's.
        t03: "<body><p>Doctor's comments are included.</p></body>",
        t04: REVIEWED,
        t05: 404,
        t06: canonical("another-test"),
      },
      redirects: { t04: "https://www.medichecks.com/products/another-test" },
    });
    assertEquals(
      tests.ids.map((id) => result.row(id)["gp_review_included"] ?? null),
      // A denial is never stored as one: the test is not stated.
      [true, null, null, null, null, null, null],
    );
    const { asked, problem, ...counts } = reviewLog(result);
    assertEquals(asked, tests.ids);
    assertEquals(counts, {
      pages_read: 3,
      reviews_found: 1,
      included: 1,
      not_included: 0,
      not_stated: 2,
      pages_unread: 4,
    });
    assertEquals(typeof problem, "string");
    // An unread page says nothing about the feed, which was read whole.
    assertEquals(result.log["status"], "success");
  },
);

Deno.test(
  "Medichecks: 24 pages a run, the longest unread first, and a run that died is not asked again",
  async () => {
    const tests = many(60);
    const rows = tests.rows();
    const runs: FakeRow[] = [];
    const askedIn = async (hoursAgo: number) => {
      const asked: string[] = [];
      const result = await run("medichecks", tests.products, rows, {
        page: 1,
        pages: tests.pages(REVIEWED),
        runs,
        asked,
      });
      // Each test database counts its ids from one.
      result.log["id"] = `run-${runs.length}`;
      // The run just logged took place this long ago.
      result.log["started_at"] = new Date(
        Date.now() - hoursAgo * 3_600_000,
      ).toISOString();
      return asked;
    };
    assertEquals(await askedIn(18), tests.ids.slice(0, 24));
    // Cut off after it wrote which pages it was going to ask for.
    runs.push({
      provider_id: "medichecks",
      scraper_function: "test",
      status: "running",
      started_at: new Date(Date.now() - 12 * 3_600_000).toISOString(),
      metadata: { review_pages: { asked: tests.ids.slice(24, 48) } },
    });
    assertEquals(await askedIn(6), tests.ids.slice(48));
    // Every page within a day: none is asked for a second time.
    assertEquals(await askedIn(1), []);
    for (const row of runs)
      row["started_at"] = new Date(
        Date.parse(String(row["started_at"])) - 86_400_000,
      ).toISOString();
    assertEquals(await askedIn(0), tests.ids.slice(0, 24));
    // The page names are in the log before the first page is read.
    const first = many(1);
    let before: unknown = null;
    const database = await run("medichecks", first.products, first.rows(), {
      page: 1,
      pages: first.pages(REVIEWED),
    });
    for (const write of database.database.writes)
      if (write.table === "scrape_runs" && write.method === "PATCH") {
        before = write.body;
        break;
      }
    assertEquals(before, { metadata: { review_pages: { asked: ["t00"] } } });
  },
);

Deno.test(
  "Medichecks: pages that all stop saying it empty nothing, one that does is emptied",
  async () => {
    const tests = many(6, { gp_review_included: true });
    const all = await run("medichecks", tests.products, tests.rows(), {
      page: 1,
      pages: tests.pages(mainOf("New words.")),
    });
    assertEquals(
      tests.ids.map((id) => all.row(id)["gp_review_included"]),
      tests.ids.map(() => true),
    );
    assertEquals(all.log["status"], "partial");
    assertEquals(
      (all.log["errors"] as FakeRow[]).map((error) => error["message"]),
      [
        "6 of 6 pages no longer state the clinician review: their format may have changed, so none was removed",
      ],
    );
    const one = await run("medichecks", tests.products, tests.rows(), {
      page: 1,
      pages: { ...tests.pages(REVIEWED), t03: mainOf("New words.") },
    });
    assertEquals(
      tests.ids.map((id) => one.row(id)["gp_review_included"]),
      [true, true, true, null, true, true],
    );
    assertEquals(one.log["status"], "success");
  },
);

Deno.test(
  "Medichecks: the feed and the pages leave one stable answer, and a second round writes nothing",
  async () => {
    const tests = many(30);
    const rows = tests.rows();
    const runs: FakeRow[] = [];
    // The feed's text says it for one test, and that test's page says nothing.
    const products = tests.products.map((product, at) =>
      at === 5
        ? {
            ...product,
            body_html: "<p>Your results are reviewed by a doctor.</p>",
          }
        : product,
    );
    const pages = {
      ...tests.pages(REVIEWED),
      t05: mainOf("Measures two markers."),
      t06: mainOf("Measures two markers."),
    };
    const round = async () => {
      let written = 0;
      // Two runs read all 30 pages, a third reads the feed alone.
      for (let at = 0; at < 3; at++) {
        const result = await run("medichecks", products, rows, {
          page: 1,
          pages,
          runs,
        });
        assertEquals(result.log["status"], "success");
        result.log["id"] = `run-${runs.length}`;
        written += Number(result.log["tests_updated"]);
      }
      for (const row of runs)
        row["started_at"] = new Date(
          Date.parse(String(row["started_at"])) - 86_400_000,
        ).toISOString();
      return written;
    };
    const answers = () => rows.map((row) => row["gp_review_included"] ?? null);
    await round();
    const settled = answers();
    assertEquals(settled.filter((answer) => answer === true).length, 29);
    assertEquals([settled[5], settled[6]], [true, null]);
    assertEquals(await round(), 0);
    assertEquals(answers(), settled);
  },
);

Deno.test(
  "Medichecks: a number in the feed that is not the length of our list is said, not only stored",
  async () => {
    // Advanced Vitamins on 31/12/2026: 12 names, and the feed's tag says 13.
    const names = Array.from({ length: 12 }, (_, i) => `Vitamin ${i}`);
    const result = await run(
      "medichecks",
      [medichecks("vitamins", [CLINIC, BLOOD, "info_biomarkers_13"])],
      [
        stored("vitamins", "medichecks", {
          biomarkers_list: names,
          biomarker_count: 12,
        }),
      ],
      { page: 1 },
    );
    const row = result.row("vitamins");
    assertEquals([row["biomarker_count"], row["biomarkers_list"]], [13, names]);
    assertEquals(
      (result.metadata["review_items"] as FakeRow[]).map((item) => [
        item["kind"],
        item["message"],
      ]),
      [["biomarkers", "Our list has 12 biomarkers, the provider states 13."]],
    );
  },
);

Deno.test(
  "one absurd price in a feed is not written, nor brings a hidden test back",
  async () => {
    const at = (id: string, price: string) =>
      medichecks(id, [KIT, BLOOD, "info_biomarkers_2"], {
        variants: [{ title: "Default Title", price, available: true }],
      });
    const result = await run(
      "medichecks",
      [at("a", "4900.00"), at("b", "45.00"), at("off", "4900.00")],
      [
        stored("a", "medichecks"),
        stored("b", "medichecks"),
        stored("off", "medichecks", { is_active: false }),
      ],
      {
        page: 1,
        changes: [
          {
            provider_id: "medichecks",
            provider_test_id: "off",
            change_type: "delisted_auto",
            created_at: "2026-12-01T00:00:00Z",
          },
        ],
      },
    );
    assertEquals(
      ["a", "b", "off"].map((id) => [
        result.row(id)["price"],
        result.row(id)["is_active"],
      ]),
      [
        [49, true],
        [45, true],
        [49, false],
      ],
    );
    assertEquals(result.status, "success");
    assertEquals(
      (
        (result.log["metadata"] as FakeRow)["review_items"] as FakeRow[]
      ).flatMap((item) => (item["kind"] === "price" ? [item["test_id"]] : [])),
      ["a", "off"],
    );
  },
);
