import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  fakeDatabase,
  type FakeRow,
  syncRequest,
  withFakeNetwork,
} from "../_shared/testing/fake-database.ts";

const handler = await captureHandler(() => import("./index.ts"));
const ORIGIN = "https://www.londonmedicallaboratory.com";
const LAB = "london-medical-laboratory";

function productPage(
  name: string,
  price: string,
  extra: { kit?: boolean; markers?: string[]; description?: string } = {},
): string {
  const record = JSON.stringify({
    "@context": "https://schema.org/",
    "@type": "Product",
    name,
    description:
      extra.description ?? "<p>A blood test that checks several markers.</p>",
    offers: {
      "@type": "Offer",
      availability: "https://schema.org/InStock",
      price,
      priceCurrency: "GBP",
    },
  });
  const markers = extra.markers ?? ["Ferritin"];
  return `<html><head><script type="application/ld+json">${record}</script></head><body>
<p>Was £999.00</p><h1>${name}</h1><p>${markers.length} health indicators tested</p><p>Next Day Results</p>
<img id="main-image" src="https://s3.eu-west-2.amazonaws.com/images.londonmedicallaboratory.co.uk/a.png">
<h4>At Home Phlebotomy</h4><p>A nurse visits.</p><p>+£80.00</p>
<h4>Onsite Test</h4><p>Visit us.</p><p>+£35.00</p>
${extra.kit ? "<h4>Royal Mail</h4><p>We post a kit.</p><p>+£3.99</p>" : "<p>This test is not available for fingerprick testing</p>"}
<h5 class="modal-title"> Group (${markers.length} Biomarkers)</h5>${markers
    .map(
      (marker) =>
        `<h3 class="accordion-header accordion-button collapsed"> ${marker} </h3>`,
    )
    .join("")}</body></html>`;
}

const listing = (...slugs: string[]) =>
  slugs.map((slug) => `<a href="/product/${slug}">Learn more</a>`).join("");
const SECTIONS =
  '<a href="/product-category/all" class="btn">All (3)</a><a href="/product-category/womens-health" class="btn">Women&#039;s Health (1)</a>';

/** The shop's sections as every run reads them, unless a test says otherwise. */
const SECTION_PAGES: Record<string, string | number> = {
  "/product-category/list": SECTIONS,
  "/product-category/womens-health": "<p>No tests here today.</p>",
};

const storedTest = (
  id: string,
  slug: string,
  name: string,
  extra: FakeRow = {},
) => ({
  id,
  provider_id: LAB,
  test_name: name,
  url: `${ORIGIN}/product/${slug}`,
  price: 39,
  is_active: true,
  biomarker_count: 1,
  biomarkers_list: ["Ferritin"],
  sample_type: "Venous",
  image_url: "https://database.test/kept.webp",
  lab_ukas_accredited: true,
  lab_cqc_regulated: true,
  lab_iso15189: true,
  ...extra,
});

async function run(
  rows: FakeRow[],
  pages: Record<string, string | number>,
  options: { changes?: FakeRow[]; query?: string } = {},
) {
  const database = fakeDatabase({
    provider_tests: rows,
    product_change_log: options.changes ?? [],
    biomarker_hub: [
      { id: "h1", name: "Ferritin", synonyms: [], status: "active" },
      { id: "h2", name: "Iron", synonyms: [], status: "active" },
    ],
  });
  const asked: string[] = [];
  const response = await withFakeNetwork(
    database,
    (request) => {
      const url = new URL(request.url);
      if (url.hostname.endsWith(".amazonaws.com"))
        return new Response(new Uint8Array([1]), {
          headers: { "content-type": "image/png" },
        });
      asked.push(url.pathname);
      const page = { ...SECTION_PAGES, ...pages }[url.pathname];
      return typeof page === "string"
        ? new Response(page)
        : new Response("", { status: page ?? 404 });
    },
    () => handler(syncRequest(options.query ?? "limit=40")),
  );
  const log = database.writes.find((write) => write.table === "scrape_runs");
  return {
    httpStatus: response.status,
    body: (await response.json()) as FakeRow,
    asked,
    database,
    log: log?.body ?? {},
    metadata: (log?.body["metadata"] ?? {}) as FakeRow,
    row: (id: string) =>
      database.tables["provider_tests"]?.find((row) => row["id"] === id) ?? {},
    named: (name: string) =>
      database.tables["provider_tests"]?.find(
        (row) => row["test_name"] === name,
      ),
  };
}

Deno.test(
  "the price, fees and flags come from the page's own record and options",
  async () => {
    const result = await run([storedTest("iron", "iron", "Iron Profile")], {
      "/product-category/all": listing("iron"),
      "/product/iron": productPage("Iron Profile", "45.00", { kit: true }),
    });
    const row = result.row("iron");
    assertEquals(
      [
        row["price"],
        row["total_expected_cost"],
        row["home_kit_available"],
        row["clinic_visit_available"],
        row["home_phlebotomy_option"],
        row["clinic_phlebotomy_cost"],
        row["home_phlebotomy_cost"],
        row["collection_fee_type"],
        row["collection_fee_amount"],
        row["sample_type"],
        row["in_stock"],
      ],
      [
        45,
        // No total is sent: the database works it out when it stores the row.
        undefined,
        true,
        true,
        true,
        35,
        80,
        null,
        null,
        "Finger-prick or venous",
        true,
      ],
    );
    assertEquals(result.log["status"], "success");
    assertEquals(result.metadata["biomarker_check"], {
      part: 1,
      compared: 1,
      match: 1,
      differ: 0,
      unreadable: 0,
      filled: 0,
      replaced: 0,
      unreadable_tests: [],
    });
  },
);

Deno.test(
  "a listed test whose address changed is followed by its full name",
  async () => {
    const result = await run(
      [
        storedTest("moved", "hair-loss-pfoile", "Female Hair Loss Advanced"),
        storedTest("gone", "old-test", "Old Test"),
      ],
      {
        "/product-category/all": listing("hair-loss-profile"),
        "/product/hair-loss-profile": productPage(
          "Female Hair Loss Advanced",
          "185.00",
        ),
      },
    );
    assertEquals(
      result.row("moved")["url"],
      `${ORIGIN}/product/hair-loss-profile`,
    );
    assertEquals(result.row("moved")["price"], 185);
    // The other page is gone for good: an answer, so the run is a success and
    // the test is left for the 72-hour rule.
    assertEquals(result.log["status"], "success");
    assertEquals("last_validated_at" in result.row("gone"), false);
    assertEquals(result.database.tables["provider_tests"]?.length, 2);
  },
);

Deno.test("a shop whose every page is gone is not a success", async () => {
  const slugs = ["a", "b", "c", "d", "e"];
  const rows = () => slugs.map((slug) => storedTest(slug, slug, slug));
  const none = await run(rows(), {
    "/product-category/all": listing(...slugs),
  });
  assertEquals(none.log["status"], "error");
  // The caller hears it too, in one sentence.
  assertEquals(none.httpStatus, 502);
  assertEquals(typeof none.body["error"], "string");
  const some = await run(rows(), {
    "/product-category/all": listing(...slugs),
    "/product/a": productPage("a", "39.00"),
  });
  assertEquals(some.log["status"], "partial");
  assertEquals("last_validated_at" in some.row("a"), true);
});

Deno.test(
  "a retired test comes back at its new address, one switched off by a person does not",
  async () => {
    const result = await run(
      [
        storedTest("listed", "listed", "Listed"),
        storedTest("auto", "hair-loss-pfoile", "Female Hair Loss Advanced", {
          is_active: false,
        }),
        storedTest("person", "well-person", "Well Person", {
          is_active: false,
        }),
      ],
      {
        "/product-category/all": listing(
          "listed",
          "hair-loss-profile",
          "well-person",
        ),
        "/product/listed": productPage("Listed", "39.00"),
        "/product/hair-loss-profile": productPage(
          "Female Hair Loss Advanced",
          "185.00",
        ),
        "/product/well-person": productPage("Well Person", "119.00"),
      },
      {
        changes: [
          {
            provider_id: LAB,
            provider_test_id: "auto",
            change_type: "delisted_auto",
            created_at: "2026-11-08T00:00:00Z",
          },
        ],
      },
    );
    assertEquals(result.row("auto")["is_active"], true);
    assertEquals(
      result.row("auto")["url"],
      `${ORIGIN}/product/hair-loss-profile`,
    );
    assertEquals("total_expected_cost" in result.row("auto"), false);
    assertEquals(result.row("person")["is_active"], false);
    assertEquals(result.database.tables["provider_tests"]?.length, 3);
  },
);

Deno.test(
  "a new product is added with its shop section and no category",
  async () => {
    const result = await run([storedTest("listed", "listed", "Listed")], {
      "/product-category/all": listing("listed", "PGx", "course"),
      "/product-category/list": SECTIONS,
      "/product-category/womens-health": listing("PGx"),
      "/product/listed": productPage("Listed", "39.00"),
      "/product/PGx": productPage("Biological Age", "199.00", {
        markers: ["Ferritin", "Iron"],
      }),
      "/product/course": productPage("Phlebotomy Training Course", "500.00"),
    });
    const added = result.named("Biological Age") ?? {};
    assertEquals(
      [
        added["url"],
        added["price"],
        added["total_expected_cost"],
        added["biomarkers_list"],
        added["source_section"],
        added["source_section_label"],
        added["sample_type"],
        added["is_active"],
      ],
      [
        `${ORIGIN}/product/PGx`,
        199,
        undefined,
        ["Ferritin", "Iron"],
        "womens-health",
        "Women's Health",
        "Venous",
        true,
      ],
    );
    assertEquals("category" in added, false);
    assertEquals("canonical_category" in added, false);
    assertEquals(result.named("Phlebotomy Training Course"), undefined);
    assertEquals(result.log["tests_new"], 1);
  },
);

Deno.test(
  "pages that could not be read are named, and the run is not a success",
  async () => {
    const rows = [
      storedTest("a", "a", "Test A"),
      storedTest("b", "b", "Test B"),
    ];
    const some = await run(structuredClone(rows), {
      "/product-category/all": listing("a", "b"),
      "/product/a": productPage("Test A", "39.00"),
      "/product/b": 503,
    });
    assertEquals(some.log["status"], "partial");
    assertEquals((some.log["errors"] as FakeRow[])[0]?.["test"], "Test B");
    assertEquals("last_validated_at" in some.row("b"), false);
    const none = await run(structuredClone(rows), {
      "/product-category/all": 503,
      "/product/a": 503,
      "/product/b": 503,
    });
    assertEquals(none.log["status"], "error");
    assertEquals(none.body["ok"], false);
    // An unread shop list never adds anything and is reported.
    const noList = await run(structuredClone(rows), {
      "/product-category/all": "<html>maintenance</html>",
      "/product/a": productPage("Test A", "39.00"),
      "/product/b": productPage("Test B", "39.00"),
    });
    assertEquals(noList.log["status"], "partial");
  },
);

Deno.test(
  "a catalogue longer than one run is read oldest first, and a dry run writes nothing",
  async () => {
    const rows = ["a", "b", "c"].map((id) => storedTest(id, id, `Test ${id}`));
    const pages = {
      "/product-category/all": listing("a", "b", "c"),
      "/product/a": productPage("Test a", "39.00"),
      "/product/b": productPage("Test b", "39.00"),
    };
    const result = await run(rows, pages, { query: "limit=2" });
    assertEquals(result.metadata["not_reached"], 1);
    assertEquals(result.asked.includes("/product/c"), false);
    const dry = await run(rows, pages, { query: "limit=2&dry=1" });
    assertEquals(
      dry.database.writes.filter(
        (write) => write.table !== "edge_function_logs",
      ),
      [],
    );
  },
);

Deno.test(
  "a product the shop's full list leaves out is found in its section",
  async () => {
    // As on 29/12/2026: Biological Age was on sale and in its section, but
    // the "all" page no longer named it.
    const result = await run([storedTest("listed", "listed", "Listed")], {
      "/product-category/all": listing("listed"),
      "/product-category/list":
        '<a href="/product-category/all" class="btn">All (1)</a><a href="/product-category/biological-age" class="btn">Longevity (1)</a>',
      "/product-category/biological-age": listing("biological-age"),
      "/product/listed": productPage("Listed", "39.00"),
      "/product/biological-age": productPage("Biological Age", "199.00"),
    });
    const added = result.named("Biological Age");
    assertEquals(added?.["price"], 199);
    assertEquals(added?.["source_section"], "biological-age");
    assertEquals(result.metadata["products_on_sale"], 2);
    assertEquals(result.log["status"], "success");
  },
);

Deno.test(
  "a section that cannot be read makes the run partial and is named",
  async () => {
    const result = await run([storedTest("listed", "listed", "Listed")], {
      "/product-category/all": listing("listed"),
      "/product-category/womens-health": 500,
      "/product/listed": productPage("Listed", "39.00"),
    });
    assertEquals(result.log["status"], "partial");
    assertEquals(
      JSON.stringify(result.log["errors"]).includes(
        "the shop section Women's Health could not be read",
      ),
      true,
    );
  },
);

Deno.test("a section the shop has removed is not a failure", async () => {
  const result = await run([storedTest("listed", "listed", "Listed")], {
    "/product-category/all": listing("listed"),
    "/product-category/womens-health": 404,
    "/product/listed": productPage("Listed", "39.00"),
  });
  assertEquals(result.log["status"], "success");
});

Deno.test(
  "a run that finds every test as stored writes one stamp and reports no update",
  async () => {
    const rows = [
      storedTest("iron", "iron", "Iron Profile"),
      storedTest("other", "other", "Other Profile"),
    ];
    const pages = {
      "/product-category/all": listing("iron", "other"),
      "/product/iron": productPage("Iron Profile", "45.00"),
      "/product/other": productPage("Other Profile", "39.00"),
    };
    const first = await run(rows, pages);
    assertEquals(
      [first.log["tests_updated"], first.log["tests_unchanged"]],
      [2, 0],
    );
    const again = await run(rows, pages);
    assertEquals(
      [again.log["tests_updated"], again.log["tests_unchanged"]],
      [0, 2],
    );
    assertEquals(
      again.database.writes
        .filter((write) => write.table === "provider_tests")
        .map((write) => [[...write.ids].sort(), Object.keys(write.body)]),
      [[["iron", "other"], ["last_validated_at"]]],
    );
  },
);

Deno.test(
  "a clinician review is what the page states: stated, denied or not stated",
  async () => {
    const withLine = (name: string, line: string) =>
      productPage(name, "39.00").replace("<h1>", `<p>${line}</p><h1>`);
    const rows = [
      storedTest("silent", "silent", "Silent", { gp_review_included: true }),
      storedTest("stated", "stated", "Stated", { gp_review_included: null }),
      storedTest("denied", "denied", "Denied", { gp_review_included: true }),
    ];
    const result = await run(rows, {
      "/product-category/all": listing("silent", "stated", "denied"),
      "/product/silent": productPage("Silent", "39.00"),
      "/product/stated": withLine("Stated", "Includes doctors analysis"),
      "/product/denied": withLine(
        "Denied",
        "Results are not reviewed by a doctor.",
      ),
    });
    assertEquals(
      ["silent", "stated", "denied"].map(
        (id) => result.row(id)["gp_review_included"],
      ),
      [null, true, false],
    );
  },
);

Deno.test(
  "a stored description the product record does not give is removed",
  async () => {
    const rows = [
      storedTest("bare", "bare", "Bare", {
        description: "Words that were never on this product's page.",
        description_scraped: "Words that were never on this product's page.",
        description_source: "scraped_verbatim",
      }),
      storedTest("told", "told", "Told", { description: "Older words." }),
    ];
    const result = await run(rows, {
      "/product-category/all": listing("bare", "told"),
      // A record whose description is a label, not a description.
      "/product/bare": productPage("Bare", "39.00", { description: "Bare" }),
      "/product/told": productPage("Told", "39.00", {
        description: "<p>Checks iron &amp; ferritin in one sample.</p>",
      }),
    });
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
      result.row("told")["description"],
      "Checks iron & ferritin in one sample.",
    );
    assertEquals(result.metadata["without_description"], 1);
  },
);

Deno.test(
  "a stored was price is removed: the product record holds one price, and no other is read",
  async () => {
    const rows = [
      storedTest("iron", "iron", "Iron Profile", {
        original_price: 59,
        was_price: 59,
      }),
    ];
    // The fixture page prints "Was £999.00" above the product, as a page can
    // for another product. It is not this product's record and is not read.
    const result = await run(rows, {
      "/product-category/all": listing("iron"),
      "/product/iron": productPage("Iron Profile", "39.00"),
    });
    const row = result.row("iron");
    assertEquals(
      [row["price"], row["original_price"], row["was_price"]],
      [39, null, null],
    );
  },
);

Deno.test(
  "a test the shop renamed takes the name in its product record",
  async () => {
    const rows = [
      storedTest("iron", "iron", "Iron Check"),
      storedTest("same", "same", "Men's Health"),
    ];
    const result = await run(rows, {
      "/product-category/all": listing("iron", "same"),
      "/product/iron": productPage("Iron Status Profile", "39.00"),
      "/product/same": productPage("Men’s Health", "39.00"),
    });
    assertEquals(
      ["iron", "same"].map((id) => result.row(id)["test_name"]),
      ["Iron Status Profile", "Men's Health"],
    );
    assertEquals(result.metadata["renamed"], [
      { test_id: "iron", from: "Iron Check", to: "Iron Status Profile" },
    ]);
  },
);

Deno.test(
  "an allergy panel stores the allergens its page itemises, and its number",
  async () => {
    // The shape of Allergy Complete, saved on 28/12/2026, with fewer names.
    const page = productPage("Allergy Complete", "249.00", {
      markers: ["Allergy Complete - ALEX Explorer"],
    }).replace(
      "</body>",
      `<h3>What allergens are tested for?</h3><p>Please see the table below for the full list of allergens.</p>
<p><strong>Moulds &amp; Yeast</strong></p><p><i>Alternaria alternata</i>,&nbsp;<i>Aspergillus fumigatus</i>, Baker's yeast</p>
<p><strong>Legumes &amp; Nuts</strong></p><p>Almond, Walnut</p>
<p><strong>Tree Pollens</strong></p><p>Hazel, Walnut</p>
<p><strong>Cereals &amp; Seeds</strong></p><p>Corn flour, Corn, cereal, Cultivated rye&nbsp;</p>
<h3>Included in the test:</h3><ul><li>ELISA-based IgE multiplex test of 295 allergens from only a finger prick sample of blood</li><li>Total IgE</li></ul></body>`,
    );
    const pages = {
      "/product-category/all": listing("allergy", "iron"),
      "/product/allergy": page,
      "/product/iron": productPage("Iron", "39.00"),
    };
    const first = await run(
      [
        storedTest("allergy", "allergy", "Allergy Complete", {
          measurement_type: "allergens",
          biomarkers_list: ["Alternaria alternata", "Almond"],
          biomarker_count: 295,
        }),
        storedTest("iron", "iron", "Iron", { measurement_type: "biomarkers" }),
      ],
      pages,
    );
    const names = [
      "Alternaria alternata",
      "Aspergillus fumigatus",
      "Baker's yeast",
      "Almond",
      "Walnut",
      "Hazel",
      "Corn flour",
      "Corn, cereal",
      "Cultivated rye",
    ];
    const row = first.row("allergy");
    assertEquals(
      [row["biomarkers_list"], row["biomarker_count"], row["measurement_type"]],
      [names, 295, "allergens"],
    );
    assertEquals(first.row("iron")["biomarkers_list"], ["Ferritin"]);
    const second = await run([row, first.row("iron")], pages);
    assertEquals(second.log["tests_updated"], 0);
  },
);

Deno.test(
  "pages without their badge and text empty no stored fact, and the run says so",
  async () => {
    const slugs = ["a", "b", "c", "d", "e"];
    const pages = (change: (html: string) => string) =>
      Object.fromEntries(
        slugs.map((slug) => [
          `/product/${slug}`,
          change(productPage(slug, "39.00")),
        ]),
      );
    const rows = () => slugs.map((slug) => storedTest(slug, slug, slug));
    const first = await run(
      rows(),
      pages((html) => html),
    );
    const held = slugs.map((slug) => ({ ...first.row(slug) }));
    assertEquals(held[0]?.["turnaround_days_text"], "Next day results");
    const second = await run(
      held.map((row) => ({ ...row })),
      pages((html) =>
        html
          .replace("Next Day Results", "Fast")
          .replace('"description"', '"summary"'),
      ),
    );
    for (const [index, slug] of slugs.entries())
      assertEquals(
        [
          second.row(slug)["turnaround_days_text"],
          second.row(slug)["description"],
        ],
        [held[index]?.["turnaround_days_text"], held[index]?.["description"]],
      );
    assertEquals(second.log["status"], "partial");
    // One page that says less than before has changed, and is counted once.
    const third = await run(
      held.map((row) => ({ ...row })),
      {
        "/product-category/all": listing(...slugs),
        ...pages((html) => html),
        "/product/b": productPage("b", "39.00").replace(
          "Next Day Results",
          "Fast",
        ),
      },
    );
    assertEquals(third.row("b")["turnaround_days_text"], null);
    assertEquals("last_validated_at" in third.row("b"), true);
    assertEquals(
      [
        third.log["status"],
        third.log["tests_updated"],
        third.log["tests_unchanged"],
      ],
      ["success", 1, 4],
    );
  },
);

Deno.test(
  "prices in another unit are not written, and no new product is added beside them",
  async () => {
    const ids = ["a", "b", "c", "d", "e"];
    const shop = (price: (id: string) => string) =>
      Object.fromEntries([
        ["/product-category/all", listing(...ids, "new")],
        ...[...ids, "new"].map((id) => [
          `/product/${id}`,
          productPage(`Test ${id}`, price(id)),
        ]),
      ]);
    const rows = () => ids.map((id) => storedTest(id, id, `Test ${id}`));
    const pence = await run(
      rows(),
      shop((id) => (id === "e" ? "45.00" : "3900.00")),
    );
    assertEquals(
      ids.map((id) => pence.row(id)["price"]),
      [39, 39, 39, 39, 39],
    );
    assertEquals(pence.named("Test new"), undefined);
    assertEquals(pence.log["status"], "partial");
    assertEquals("last_validated_at" in pence.row("a"), false);
    // A price that went up everywhere is written, and the new test added.
    const dearer = await run(
      rows(),
      shop(() => "45.00"),
    );
    assertEquals(
      [dearer.row("a")["price"], dearer.named("Test new")?.["price"]],
      [45, 45],
    );
  },
);

Deno.test(
  "a shop that moved every address and prints pence is not read as pounds",
  async () => {
    const ids = ["a", "b", "c", "d"];
    const shop = (price: string) =>
      Object.fromEntries([
        [
          "/product-category/all",
          listing("new", ...ids.map((id) => `${id}-2`)),
        ],
        ["/product/new", productPage("Test new", price)],
        ...ids.map((id) => [
          `/product/${id}-2`,
          productPage(`Test ${id}`, price),
        ]),
      ]);
    const rows = () => ids.map((id) => storedTest(id, id, `Test ${id}`));
    const pence = await run(rows(), shop("3900.00"));
    assertEquals(
      ids.map((id) => pence.row(id)["price"]),
      [39, 39, 39, 39],
    );
    assertEquals(pence.named("Test new"), undefined);
    assertEquals(
      (pence.log["errors"] as FakeRow[]).some(({ message }) =>
        String(message).startsWith("4 of 4 prices are over 3 times"),
      ),
      true,
    );
    const pounds = await run(rows(), shop("45.00"));
    assertEquals(
      [
        pounds.row("a")["price"],
        pounds.row("a")["url"],
        pounds.named("Test new")?.["price"],
      ],
      [45, `${ORIGIN}/product/a-2`, 45],
    );
  },
);

Deno.test(
  "one absurd price among right ones is not written, and a person is told",
  async () => {
    const ids = ["a", "b", "c", "d", "e"];
    const result = await run(
      ids.map((id) => storedTest(id, id, `Test ${id}`)),
      Object.fromEntries([
        ["/product-category/all", listing(...ids)],
        ...ids.map((id) => [
          `/product/${id}`,
          productPage(`Test ${id}`, id === "c" ? "0.39" : "45.00"),
        ]),
      ]),
    );
    assertEquals(
      ids.map((id) => result.row(id)["price"]),
      [45, 45, 39, 45, 45],
    );
    assertEquals("last_validated_at" in result.row("c"), false);
    assertEquals(
      (result.metadata["review_items"] as FakeRow[])
        .filter((item) => item["kind"] === "price")
        .map((item) => [item["test_id"], item["message"]]),
      [
        [
          "c",
          "The provider's price went from £39 to £0.39. That is too far to be right, so it was not written. Check the page.",
        ],
      ],
    );
    assertEquals(result.log["status"], "success");
  },
);
