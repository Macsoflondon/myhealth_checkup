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
  providerId: "medichecks" | "clinilabs",
  products: FakeRow[],
  rows: FakeRow[],
  options: {
    page?: number;
    changes?: FakeRow[];
    /** Earlier runs in the log. */
    runs?: FakeRow[];
    /** Answers the feed request instead of the products. */
    feed?: () => Response;
  } = {},
) {
  const database = fakeDatabase({
    provider_tests: rows,
    biomarker_hub: HUB,
    product_change_log: options.changes ?? [],
    scrape_runs: options.runs ?? [],
  });
  const result = await withFakeNetwork(
    database,
    (request) =>
      request.url.includes("/products.json")
        ? (options.feed?.() ?? Response.json({ products }))
        : null,
    () =>
      runStoreSync({
        db: createClient("https://database.test", "test-only-key"),
        providerId,
        store: STORES[providerId]!,
        functionName: "test",
        userAgent: "test",
        page: options.page ?? null,
        dry: false,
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
      "Blood",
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
      "Blood",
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
    // Our list decides the stored count.
    assertEquals(result.row("own")["biomarker_count"], 2);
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
          "product feed: products.json gave no answer in 20 seconds; database copy: no successful fetch in the last two hours",
      },
    ]);
    // The caller hears it too: an error status and the same sentence.
    assertEquals(result.httpStatus, 502);
    assertEquals(
      result.body["error"],
      "The run failed: product feed: products.json gave no answer in 20 seconds; database copy: no successful fetch in the last two hours.",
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
