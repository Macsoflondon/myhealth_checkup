import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  fakeDatabase,
  type FakeRow,
  syncRequest,
  withFakeNetwork,
} from "../_shared/testing/fake-database.ts";

const handler = await captureHandler(() => import("./index.ts"));
// ---------------------------------------------------------------------------
// Whole runs against a fake database and store.
// ---------------------------------------------------------------------------

const GOODBODY = "goodbody-clinic";
const facts = (lines: Record<string, string>) =>
  `<h2>Key facts</h2><ul>${Object.entries(lines)
    .map(([label, text]) => `<li><strong>${label}:</strong> ${text}</li>`)
    .join("")}</ul>`;
const OWN = "Organise my own blood collection";
const CLINIC = "Blood taken by a professional in-clinic";
const NURSE = "Book a home nurse visit to have your blood sample taken";
const KIT = "Blood taken at home via finger-prick kit";

const goodbodyProduct = (
  handle: string,
  title: string,
  options: Array<[string, string]>,
  body = "",
  extra: FakeRow = {},
) => ({
  title,
  handle,
  product_type: "",
  tags: ["All Home Tests", "Cancer Tests"],
  body_html: body,
  variants: options.map(([option1, price]) => ({
    title: option1,
    option1,
    price,
    available: true,
  })),
  images: [{ src: `https://cdn.shopify.com/s/files/${handle}.jpg` }],
  ...extra,
});

const storedTest = (id: string, name: string, extra: FakeRow = {}) => ({
  id,
  provider_id: GOODBODY,
  test_name: name,
  url: `https://goodbodyclinic.com/products/${id}`,
  price: 49,
  is_active: true,
  biomarker_count: 1,
  biomarkers_list: ["Cortisol"],
  sample_type: "Venous blood",
  image_url: "https://database.test/kept.webp",
  lab_ukas_accredited: true,
  lab_cqc_regulated: true,
  lab_iso15189: true,
  ...extra,
});

const HUB = [
  {
    id: "h1",
    name: "Cortisol",
    abbreviation: null,
    synonyms: ["Serum cortisol"],
    status: "active",
    canonical_id: null,
  },
  {
    id: "h2",
    name: "Ferritin",
    abbreviation: null,
    synonyms: [],
    status: "active",
    canonical_id: null,
  },
  {
    id: "h3",
    name: "Iron",
    abbreviation: null,
    synonyms: [],
    status: "active",
    canonical_id: null,
  },
];

async function run(
  products: unknown,
  rows: FakeRow[],
  options: {
    provider?: string;
    changes?: FakeRow[];
    failing?: string[];
    accept?: (table: string, row: FakeRow) => boolean;
    query?: string;
  } = {},
) {
  const database = fakeDatabase(
    {
      provider_tests: rows,
      product_change_log: options.changes ?? [],
      biomarker_hub: HUB,
    },
    { failing: options.failing, accept: options.accept },
  );
  const response = await withFakeNetwork(
    database,
    (request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/products.json"))
        return products === null
          ? new Response("busy", { status: 429 })
          : Response.json({
              products: url.searchParams.get("page") === "1" ? products : [],
            });
      if (url.hostname === "cdn.shopify.com")
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "image/jpeg" },
        });
      return null;
    },
    () =>
      handler(
        syncRequest(
          `provider=${options.provider ?? GOODBODY}${options.query ?? ""}`,
        ),
      ),
  );
  const [log = {}] = database.tables["scrape_runs"] ?? [];
  return {
    body: (await response.json()) as FakeRow,
    database,
    log,
    metadata: (log["metadata"] ?? {}) as FakeRow,
    row: (id: string) =>
      database.tables["provider_tests"]?.find((row) => row["id"] === id),
    named: (name: string) =>
      database.tables["provider_tests"]?.find(
        (row) => row["test_name"] === name,
      ),
  };
}

const cortisol = goodbodyProduct(
  "cortisol",
  "Cortisol",
  [
    [KIT, "45.00"],
    [CLINIC, "75.00"],
    [NURSE, "89.00"],
  ],
  facts({ Measures: "serum cortisol", Results: "within 5 working days" }),
);

Deno.test(
  "a new test is added with everything its page states and no category",
  async () => {
    const result = await run(
      [
        cortisol,
        goodbodyProduct(
          "iron-check",
          "Iron Check",
          [[KIT, "79.00"]],
          facts({
            Measures: "two markers: ferritin and iron",
            Results: "emailed within 3 to 5 working days with a GP report",
          }),
        ),
      ],
      [storedTest("cortisol", "Cortisol")],
    );
    const added = result.named("Iron Check") ?? {};
    assertEquals(result.log["status"], "success");
    assertEquals(result.log["tests_new"], 1);
    assertEquals(
      {
        test: added["provider_test_id"],
        url: added["url"],
        price: added["price"],
        total: added["total_expected_cost"],
        kit: added["home_kit_available"],
        clinic: added["clinic_visit_available"],
        clinicCost: added["clinic_phlebotomy_cost"],
        sample: added["sample_type"],
        time: added["turnaround_days_text"],
        list: added["biomarkers_list"],
        count: added["biomarker_count"],
        section: added["source_section"],
        review: added["gp_review_included"],
        // The database writes it, from the accreditation record.
        lab: "lab_ukas_accredited" in added,
        active: added["is_active"],
        stock: added["in_stock"],
        source: added["description_source"],
      },
      {
        test: "iron-check",
        url: "https://goodbodyclinic.com/products/iron-check",
        price: 79,
        // No total is sent: the database works it out when it stores the row.
        total: undefined,
        kit: true,
        clinic: false,
        clinicCost: null,
        sample: "Finger-prick",
        time: "Results in 3–5 working days",
        list: ["Ferritin", "Iron"],
        count: 2,
        section: "cancer",
        review: true,
        lab: false,
        active: true,
        stock: true,
        source: "scraped_verbatim",
      },
    );
    const insert = result.database.writes.find(
      (write) => write.table === "provider_tests" && write.method === "POST",
    );
    assertEquals("category" in (insert?.body ?? {}), false);
    assertEquals("canonical_category" in (insert?.body ?? {}), false);
    // The picture is copied, and the listing points at the copy.
    assertEquals(result.database.uploads.length, 1);
    assertEquals(
      String(added["image_url"]).startsWith(
        "https://database.test/storage/v1/object/public/provider-test-images/goodbody-clinic/",
      ),
      true,
    );
    const change = result.database.writes.find(
      (write) => write.table === "product_change_log",
    );
    assertEquals(change?.body["change_type"], "listed_auto");
  },
);

Deno.test("only a job's retirement is undone, never a person's", async () => {
  const hidden = { is_active: false, price: 40 };
  const products = ["auto", "manual", "unlogged", "both"].map((handle) =>
    goodbodyProduct(handle, `Test ${handle}`, [
      [OWN, "199.00"],
      [CLINIC, "239.00"],
    ]),
  );
  const change = (id: string, type: string, day: number) => ({
    provider_id: GOODBODY,
    provider_test_id: id,
    change_type: type,
    created_at: `2026-10-${day}T00:00:00Z`,
  });
  const result = await run(
    [cortisol, ...products],
    [
      storedTest("cortisol", "Cortisol"),
      storedTest("auto", "Test auto", hidden),
      storedTest("manual", "Test manual", hidden),
      storedTest("unlogged", "Test unlogged", hidden),
      storedTest("both", "Test both", hidden),
    ],
    {
      changes: [
        change("auto", "delisted_auto", 28),
        change("auto", "relisted_manual", 29),
        change("auto", "delisted_auto", 31),
        change("manual", "delisted_manual", 28),
        change("both", "delisted_manual", 27),
        change("both", "delisted_auto", 28),
      ],
    },
  );
  const back = result.row("auto") ?? {};
  assertEquals(back["is_active"], true);
  assertEquals(back["price"], 199);
  assertEquals("total_expected_cost" in back, false);
  assertEquals(back["collection_fee_type"], "self_arranged");
  assertEquals(back["clinic_phlebotomy_cost"], 40);
  for (const id of ["manual", "unlogged", "both"])
    assertEquals(result.row(id)?.["is_active"], false, id);
  // Nothing was added a second time beside a switched-off test.
  assertEquals(result.database.tables["provider_tests"]?.length, 5);
  assertEquals(result.metadata["review_count"], 3);
  assertEquals(
    result.database.writes.filter(
      (write) => write.body["change_type"] === "relisted_auto",
    ).length,
    1,
  );
});

Deno.test("names that differ by one digit are different tests", async () => {
  const nipt = (n: number, price: string) =>
    goodbodyProduct(`safe-${n}-new`, `PrenatalSAFE ${n}`, [[OWN, price]]);
  const result = await run(
    [nipt(3, "315.00"), nipt(5, "375.00")],
    [
      storedTest("safe-5", "PrenatalSAFE 5"),
      storedTest("safe-3", "PrenatalSAFE 3"),
    ],
  );
  assertEquals(result.row("safe-3")?.["price"], 315);
  assertEquals(result.row("safe-5")?.["price"], 375);
  assertEquals(
    result.row("safe-3")?.["url"],
    "https://goodbodyclinic.com/products/safe-3-new",
  );
});

Deno.test("a similar name never takes over another test", async () => {
  const result = await run(
    [
      goodbodyProduct("signature", "The Signature Well Woman Blood Test", [
        [CLINIC, "375.00"],
      ]),
    ],
    [
      storedTest("essential", "Essential Well Woman Blood Test", {
        price: 129,
      }),
    ],
  );
  assertEquals(result.row("essential")?.["price"], 129);
  assertEquals("last_validated_at" in (result.row("essential") ?? {}), false);
  assertEquals(
    result.named("The Signature Well Woman Blood Test")?.["price"],
    375,
  );
  // One of one listed tests is gone from the feed: the feed is in doubt.
  assertEquals(result.log["status"], "partial");
});

Deno.test("products that are not tests stay out", async () => {
  const notTests = [
    goodbodyProduct("gp", "GP Consultation", [["GP Consultation", "59.99"]]),
    goodbodyProduct("draw", "Blood Draw Appointment", [[CLINIC, "45.00"]]),
    goodbodyProduct("mri", "Prostate MRI Scan", [["Book", "599.00"]]),
    goodbodyProduct("holter", "Heart Recording", [["24 Hours", "199.00"]]),
    goodbodyProduct("nad", "NAD+ Injection Kits", [["Pen Kit", "239.00"]]),
    goodbodyProduct("free", "Free Test", [[KIT, "0.00"]]),
  ];
  const result = await run(
    [cortisol, ...notTests],
    [storedTest("cortisol", "Cortisol")],
  );
  assertEquals(result.database.tables["provider_tests"]?.length, 1);
  assertEquals((result.metadata["not_added"] as unknown[]).length, 6);
  const london = (handle: string, extra: FakeRow) =>
    goodbodyProduct(handle, handle, [["Default Title", "11.00"]], "", {
      product_type: "Blood testing kit",
      ...extra,
    });
  const kits = await run(
    [
      london("listed", {}),
      london("spare-tubes", { product_type: "" }),
      london("blood-count", {
        body_html:
          "<p>This is an add-on test to an existing purchased test.</p>",
      }),
    ],
    [
      storedTest("listed", "listed", {
        provider_id: "london-health-company",
        url: "https://londonhealthcompany.co.uk/products/listed",
      }),
    ],
    { provider: "london-health-company" },
  );
  assertEquals(kits.database.tables["provider_tests"]?.length, 1);
});

Deno.test(
  "a run that could not read its source never reports success",
  async () => {
    const rows = () => [storedTest("cortisol", "Cortisol")];
    for (const [label, products] of [
      ["refused", null],
      ["empty", []],
    ] as const) {
      const result = await run(products, rows());
      assertEquals(result.log["status"], "error", label);
      assertEquals(result.body["ok"], false, label);
      assertEquals(
        "last_validated_at" in (result.row("cortisol") ?? {}),
        false,
      );
    }
    const unread = await run([cortisol], rows(), {
      failing: ["provider_tests"],
    });
    assertEquals(unread.log["status"], "error");
    // Without the change log a person's decision cannot be checked.
    const blind = await run(
      [cortisol, goodbodyProduct("new", "New", [[KIT, "20.00"]])],
      [...rows(), storedTest("off", "Off", { is_active: false })],
      { failing: ["product_change_log"] },
    );
    assertEquals(blind.named("New"), undefined);
    assertEquals(blind.log["status"], "partial");
  },
);

Deno.test(
  "an excluded product is recorded, and a dry run writes nothing",
  async () => {
    const products = [
      cortisol,
      goodbodyProduct("new", "New", [[KIT, "20.00"]]),
    ];
    const excluded = await run(products, [storedTest("cortisol", "Cortisol")], {
      accept: (table) => table !== "provider_tests",
    });
    assertEquals(excluded.log["tests_new"], 0);
    assertEquals(excluded.log["status"], "success");
    const dry = await run(products, [storedTest("cortisol", "Cortisol")], {
      query: "&dry=1",
    });
    assertEquals(
      dry.database.writes.filter(
        (write) => write.table !== "edge_function_logs",
      ),
      [],
    );
    assertEquals((dry.body["added"] as unknown[]).length, 1);
  },
);

Deno.test(
  "a stored list that names other biomarkers is replaced with the provider's",
  async () => {
    const result = await run(
      [cortisol],
      [
        storedTest("cortisol", "Cortisol", {
          biomarkers_list: ["Cortisol", "Iron"],
          biomarker_count: 2,
        }),
      ],
    );
    const row = result.row("cortisol");
    assertEquals(
      [row?.["biomarkers_list"], row?.["biomarker_count"]],
      [["Serum cortisol"], 1],
    );
    const [item] = result.metadata["review_items"] as FakeRow[];
    assertEquals(
      String(item?.["message"]).endsWith("Only ours: Iron."),
      true,
      String(item?.["message"]),
    );
    assertEquals(
      (result.metadata["biomarker_check"] as FakeRow)["replaced"],
      1,
    );
    assertEquals(result.log["status"], "success");
  },
);

Deno.test(
  "an address wins over a renamed title, and no product is given to two tests",
  async () => {
    const london = "https://londonhealthcompany.co.uk/products";
    const row = (id: string, name: string, url: string | null) =>
      storedTest(id, name, { provider_id: "london-health-company", url });
    const kit = (handle: string, title: string, price: string) =>
      goodbodyProduct(handle, title, [["Default Title", price]], "", {
        product_type: "Blood testing kit",
      });
    const result = await run(
      [
        kit("unchanged", "New Vitamin D", "29.99"),
        kit("ferritin", "Ferritin", "35"),
      ],
      [
        row("name-only", "New Vitamin D", null),
        row("renamed", "Old Vitamin Profile", `${london}/unchanged/?v=1`),
        row("duplicate", "Old Vitamin Profile", `${london}/unchanged`),
        row("fallback", "Ferritin", `${london}/missing`),
      ],
      { provider: "london-health-company", query: "&dry=1" },
    );
    const decision = (id: string) =>
      (result.body["decisions"] as FakeRow[]).find((d) => d["db_id"] === id);
    assertEquals(decision("renamed")?.["method"], "url");
    assertEquals(decision("renamed")?.["base_price"], 29.99);
    assertEquals(decision("fallback")?.["method"], "exact");
    assertEquals(decision("duplicate")?.["confident"], false);
    assertEquals(decision("name-only")?.["confident"], false);
  },
);

Deno.test(
  "an empty list is filled from the Measures line or marked not stated, and names we do not know change nothing",
  async () => {
    const product = (handle: string, label: string, text: string) =>
      goodbodyProduct(
        handle,
        handle,
        [[KIT, "49.00"]],
        facts({ [label]: text }),
      );
    const result = await run(
      [
        product(
          "liver",
          "Measures",
          "ALT, ALP and albumin; all three from the finger-prick sample",
        ),
        product("allergy", "Tests", "295 individual allergens plus total IgE"),
        product("kept", "Measures", "ferritin and iron"),
      ],
      [
        storedTest("liver", "liver", {
          biomarker_count: 3,
          biomarkers_list: [],
        }),
        storedTest("allergy", "allergy", {
          biomarker_count: 300,
          biomarkers_list: null,
        }),
        storedTest("kept", "kept", {
          biomarker_count: 2,
          biomarkers_list: ["Hand A", "Hand B"],
        }),
      ],
    );
    assertEquals(result.row("liver")?.["biomarkers_list"], [
      "ALT",
      "ALP",
      "Albumin",
    ]);
    assertEquals(result.row("liver")?.["biomarkers_not_stated"], false);
    assertEquals(result.row("liver")?.["biomarker_count"], 3);
    assertEquals(result.row("allergy")?.["biomarkers_not_stated"], true);
    assertEquals(result.row("allergy")?.["biomarkers_list"], null);
    // The page's number and what it counts.
    assertEquals(result.row("allergy")?.["biomarker_count"], 295);
    assertEquals(result.row("allergy")?.["measurement_type"], "allergens");
    assertEquals(result.row("kept")?.["biomarkers_list"], ["Hand A", "Hand B"]);
    assertEquals("biomarkers_not_stated" in (result.row("kept") ?? {}), false);
  },
);

Deno.test(
  "a logo or a picture the shop gives to many products is never stored, and a stored one is removed",
  async () => {
    const logo = "https://cdn.shopify.com/s/files/goodbody-logo.png";
    const everywhere = "https://cdn.shopify.com/s/files/kit-box.jpg";
    const options: Array<[string, string]> = [[KIT, "49.00"]];
    const WORDS = "<p>The provider's own words about this test.</p>";
    const shared = ["s1", "s2", "s3", "s4", "s5", "s6"];
    const products = [
      goodbodyProduct("own", "Own", options, WORDS),
      goodbodyProduct("named", "Named", options, WORDS, {
        images: [{ src: logo }],
      }),
      ...shared.map((id) =>
        goodbodyProduct(id, id.toUpperCase(), options, WORDS, {
          images: [{ src: `${everywhere}?v=${id}` }],
        }),
      ),
    ];
    // A picture is stored under the row's id, which is a UUID.
    const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const rows = [
      // No picture yet: the product's own is copied.
      { ...storedTest("own", "Own", { image_url: null }), id: uuid(1) },
      // A copy that failed once left the provider's logo address behind.
      { ...storedTest("named", "Named", { image_url: logo }), id: uuid(2) },
      ...shared.map((id, index) => ({
        ...storedTest(id, id.toUpperCase(), { image_url: null }),
        id: uuid(index + 3),
      })),
    ];
    const result = await run(products, rows);
    assertEquals(
      String(result.row(uuid(1))?.["image_url"]).includes(
        "/provider-test-images/goodbody-clinic/",
      ),
      true,
    );
    assertEquals(result.row(uuid(2))?.["image_url"], null);
    assertEquals(
      shared.map((_, index) => result.row(uuid(index + 3))?.["image_url"]),
      shared.map(() => null),
    );
    assertEquals(result.log["status"], "success");
    // Only the one product picture was copied.
    assertEquals(result.database.uploads.length, 1);
  },
);
