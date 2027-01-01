import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  fakeDatabase,
  type FakeRow,
  syncRequest,
  withFakeNetwork,
} from "../_shared/testing/fake-database.ts";

const handler = await captureHandler(() => import("./index.ts"));
const ORIGIN = "https://randoxhealth.com/en-GB/product";

const page = (name: string, extra: FakeRow = {}) =>
  `<html><head><script id="ng-state" type="application/json">${JSON.stringify({
    "service-details": {
      name,
      price: 46,
      out_of_stock: false,
      description: `${name} explained by Randox in its own words, at length.`,
      whats_included: [{ id: "1", description: "Ferritin", is_panel: false }],
      service_points: [
        {
          text: "Your results are typically ready within 2-3 days of our laboratory receiving your sample. Some results are available in as little as 6 hours",
        },
      ],
      ...extra,
    },
  })}</script></head><body><p>From £999</p><p>Results within 9 days</p></body></html>`;

const storedTest = (path: string, name: string, extra: FakeRow = {}) => ({
  id: path,
  provider_id: "randox",
  test_name: name,
  url: `${ORIGIN}/${path}`,
  price: 40,
  is_active: true,
  biomarker_count: 1,
  biomarkers_list: ["Ferritin"],
  lab_ukas_accredited: true,
  ...extra,
});

async function run(
  rows: FakeRow[],
  paths: string[],
  pages: Record<string, string | number>,
  options: {
    exclusions?: string[];
    runs?: FakeRow[];
    query?: string;
    sitemap?: number;
    /** Where an address lands after a redirect. */
    landed?: Record<string, string>;
    accept?: (table: string, row: FakeRow) => boolean;
  } = {},
) {
  const database = fakeDatabase(
    {
      provider_tests: rows,
      provider_test_exclusions: (options.exclusions ?? []).map(
        (product_path) => ({ provider_id: "randox", product_path }),
      ),
      biomarker_hub: [
        { id: "h1", name: "Ferritin", synonyms: [], status: "active" },
      ],
      scrape_runs: options.runs ?? [],
    },
    options.accept ? { accept: options.accept } : {},
  );
  const response = await withFakeNetwork(
    database,
    (request) => {
      if (new URL(request.url).pathname === "/sitemap.xml")
        return options.sitemap
          ? new Response("", { status: options.sitemap })
          : new Response(
              `<urlset>${paths.map((path) => `<url><loc>${ORIGIN}/${path}</loc></url>`).join("")}</urlset>`,
            );
      const path = request.url.replace(`${ORIGIN}/`, "");
      const found = pages[path];
      const response =
        typeof found === "string"
          ? new Response(found)
          : new Response("", { status: found ?? 404 });
      const landed = options.landed?.[path];
      if (landed)
        Object.defineProperty(response, "url", {
          value: `${ORIGIN}/${landed}`,
        });
      return response;
    },
    () => handler(syncRequest(options.query ?? "limit=40")),
  );
  const log =
    database.writes.find((write) => write.table === "scrape_runs")?.body ?? {};
  return {
    httpStatus: response.status,
    body: (await response.json()) as FakeRow,
    database,
    log,
    metadata: (log["metadata"] ?? {}) as FakeRow,
    row: (id: string) => rows.find((row) => row["id"] === id) ?? {},
    named: (name: string) => rows.find((row) => row["test_name"] === name),
  };
}

Deno.test(
  "price, stock and biomarkers come from the product's own record",
  async () => {
    const result = await run(
      [
        storedTest("home/iron", "Iron", {
          biomarkers_list: ["Ferritin", "Iron"],
        }),
      ],
      ["home/iron"],
      { "home/iron": page("Iron", { out_of_stock: true }) },
    );
    const row = result.row("home/iron");
    assertEquals([row["price"], row["in_stock"]], [46, false]);
    assertEquals(
      [row["biomarkers_list"], row["biomarker_count"]],
      [["Ferritin"], 1],
    );
    assertEquals(
      row["turnaround_days_text"],
      "Results typically within 2–3 days",
    );
    assertEquals(result.log["status"], "success");
    assertEquals(
      (result.metadata["biomarker_check"] as FakeRow)["replaced"],
      1,
    );
    assertEquals(
      (result.metadata["review_items"] as FakeRow[]).map(
        (item) => item["kind"],
      ),
      ["stock", "listing"],
    );
  },
);

Deno.test(
  "a run that could not read its pages or its sitemap never reports success",
  async () => {
    const rows = () => [
      storedTest("home/a", "A"),
      storedTest("home/b", "B"),
      storedTest("home/c", "C"),
    ];
    const paths = ["home/a", "home/b", "home/c"];
    const some = await run(rows(), paths, {
      "home/a": page("A"),
      "home/b": 503,
      "home/c": 404,
    });
    assertEquals(some.log["status"], "partial");
    assertEquals(
      (some.log["errors"] as FakeRow[]).map((error) => error["test"]),
      ["B"],
    );
    assertEquals("last_validated_at" in some.row("home/b"), false);
    const gone = await run(rows().slice(0, 2), ["home/a", "home/b"], {
      "home/a": page("A"),
    });
    assertEquals(gone.log["status"], "success");
    const none = await run(rows(), paths, {
      "home/a": 429,
      "home/b": 429,
      "home/c": 429,
    });
    assertEquals(none.log["status"], "error");
    // The caller hears it too, in one sentence.
    assertEquals(none.httpStatus, 502);
    assertEquals(
      String(none.body["error"]).startsWith(
        "The run failed: the provider asked us to slow down (",
      ),
      true,
    );
    assertEquals([gone.httpStatus, "error" in gone.body], [200, false]);
    const moved = await run(rows(), paths, {});
    assertEquals(moved.log["status"], "error");
    const beyond = await run(rows(), paths, {}, { query: "limit=2&offset=40" });
    assertEquals(beyond.log["status"], "error");
    for (const sitemap of [500, 200]) {
      const unread = await run(
        rows(),
        sitemap === 200 ? [] : paths,
        {},
        {
          sitemap: sitemap === 200 ? undefined : sitemap,
          runs: [
            {
              provider_id: "randox",
              scraper_function: "mhc-randox-scrape",
              metadata: { offset: 0, limit: 40 },
            },
          ],
        },
      );
      assertEquals(unread.log["status"], "error");
      // The same window is read again next time.
      assertEquals(
        [unread.metadata["offset"], unread.metadata["limit"]],
        [40, 0],
      );
    }
  },
);

Deno.test(
  "a test that goes from the clinic to a home kit, or back, takes the new address's collection",
  async () => {
    const clinic = {
      home_kit_available: false,
      clinic_visit_available: true,
      home_phlebotomy_option: false,
      clinic_phlebotomy_cost: 0,
      home_phlebotomy_cost: null,
      sample_type: "Venous",
      collection_method: "Clinic appointment",
    };
    const kit = {
      home_kit_available: true,
      clinic_visit_available: false,
      home_phlebotomy_option: false,
      clinic_phlebotomy_cost: null,
      home_phlebotomy_cost: null,
      sample_type: "Finger-prick",
      collection_method: "Home finger-prick kit",
    };
    const follow = async (from: string, held: FakeRow, to: string, text = "") =>
      (
        await run([storedTest(from, "Iron", held)], [to], {
          [to]: page("Iron", {
            description: `Iron explained by Randox in its own words. ${text}`,
          }),
        })
      ).row(from);
    const collection = (row: FakeRow) =>
      Object.fromEntries(
        Object.keys(kit).map((column) => [column, row[column]]),
      );

    const toHome = await follow(
      "clinic/iron",
      clinic,
      "home/iron-kit",
      "You take a finger-prick sample.",
    );
    assertEquals(toHome["url"], `${ORIGIN}/home/iron-kit`);
    assertEquals(collection(toHome), kit);
    const toClinic = await follow("home/iron-kit", kit, "clinic/iron");
    assertEquals(collection(toClinic), {
      ...clinic,
      collection_method: "Clinic visit",
    });
    // A kit page that does not say how is not stated, never still a blood draw.
    const silent = await follow("clinic/iron", clinic, "home/iron-kit");
    assertEquals(
      [silent["sample_type"], silent["collection_method"]],
      [null, "Home kit"],
    );
    // A new address of the same kind keeps our own wording.
    const same = await follow("clinic/iron", clinic, "clinic/iron-new");
    assertEquals(collection(same), clinic);
  },
);

Deno.test(
  "an address that opens another page gives no price, a clinic test of the same name included",
  async () => {
    for (const landed of ["clinic/iron", "clinic/other"]) {
      const result = await run(
        [storedTest("home/iron", "Iron"), storedTest("home/b", "B")],
        ["home/iron", "home/b"],
        { "home/iron": page("Iron", { price: 120 }), "home/b": page("B") },
        { landed: { "home/iron": landed } },
      );
      assertEquals(result.row("home/iron")["price"], 40, landed);
      assertEquals(result.metadata["pages_gone"], 1);
    }
    // The same address in other letters, or with a last slash, is the same.
    const same = await run(
      [storedTest("home/iron", "Iron")],
      ["home/iron"],
      { "home/iron": page("Iron") },
      { landed: { "home/iron": "home/Iron/?ref=1" } },
    );
    assertEquals(same.row("home/iron")["price"], 46);
  },
);

Deno.test("prices in another unit are not written", async () => {
  const ids = ["home/a", "home/b", "home/c", "home/d"];
  const pages = (price: number, only = ids) =>
    Object.fromEntries(
      ids.map((id) => [id, page(id, only.includes(id) ? { price } : {})]),
    );
  const rows = () => ids.map((id) => storedTest(id, id));
  const pence = await run(rows(), ids, pages(4600));
  assertEquals(
    ids.map((id) => pence.row(id)["price"]),
    [40, 40, 40, 40],
  );
  assertEquals(pence.log["status"], "partial");
  assertEquals("last_validated_at" in pence.row("home/a"), false);
  // Nor is one that looks right, nor a new product read before all of them.
  const early = await run(rows(), ["home/0-new", ...ids, "home/e"], {
    ...pages(4600),
    "home/0-new": page("New Panel", { price: 9900 }),
    "home/e": page("home/e", { price: 9900 }),
  });
  assertEquals(
    ids.map((id) => early.row(id)["price"]),
    [40, 40, 40, 40],
  );
  assertEquals(early.named("New Panel"), undefined);
  const mixed = await run(
    [...rows(), storedTest("home/e", "home/e")],
    [...ids, "home/e"],
    {
      ...pages(4600),
      "home/e": page("home/e", { price: 50 }),
    },
  );
  assertEquals(mixed.row("home/e")["price"], 40);
  // A window with one listed test in it knows pence when it sees them.
  const alone = await run([storedTest("home/a", "home/a")], ["home/a"], {
    "home/a": page("home/a", { price: 4600 }),
  });
  assertEquals(
    [alone.row("home/a")["price"], alone.log["status"]],
    [40, "partial"],
  );
  // One test sold in another form is followed.
  const one = await run(rows(), ids, pages(160, ["home/a"]));
  assertEquals(
    ids.map((id) => one.row(id)["price"]),
    [160, 46, 46, 46],
  );
  assertEquals(one.log["status"], "success");
});

Deno.test("each run reads the next window and wraps round", async () => {
  const last = (offset: number, limit: number) => ({
    runs: [
      {
        provider_id: "randox",
        scraper_function: "mhc-randox-scrape",
        metadata: { offset, limit },
      },
    ],
    query: "limit=2",
  });
  const paths = ["home/a", "home/b", "home/c"];
  const pages = Object.fromEntries(paths.map((path) => [path, page(path)]));
  const rows = () => paths.map((path) => storedTest(path, path));
  const second = await run(rows(), paths, pages, last(0, 2));
  assertEquals("last_validated_at" in second.row("home/a"), false);
  assertEquals("last_validated_at" in second.row("home/c"), true);
  assertEquals((second.metadata["biomarker_check"] as FakeRow)["part"], 2);
  const third = await run(rows(), paths, pages, last(2, 2));
  assertEquals("last_validated_at" in third.row("home/a"), true);
});

Deno.test(
  "only a new product that is a test and not excluded is added, without a category",
  async () => {
    const result = await run(
      [
        storedTest("clinic/listed", "Listed"),
        storedTest("clinic/off", "Off", { is_active: false }),
        storedTest("clinic/old-address", "Moved", { is_active: false }),
      ],
      [
        "clinic/listed",
        "clinic/off",
        "clinic/new-address",
        "clinic/new-test",
        "clinic/flu-vaccination",
        "clinic/withdrawn",
        "clinic/ecg",
      ],
      {
        "clinic/listed": page("Listed"),
        "clinic/off": page("Off"),
        "clinic/new-address": page("Moved"),
        "clinic/new-test": page("New Test"),
        "clinic/flu-vaccination": page("Flu Vaccine"),
        "clinic/withdrawn": "<html>nothing here</html>",
        "clinic/ecg": page("ECG Test"),
      },
      { exclusions: ["clinic/ecg"] },
    );
    const added = result.named("New Test") ?? {};
    assertEquals(
      [
        added["price"],
        added["clinic_visit_available"],
        added["clinic_phlebotomy_cost"],
        added["home_kit_available"],
        added["biomarkers_list"],
        added["source_section"],
        // The database writes it, from the accreditation record.
        "lab_ukas_accredited" in added,
      ],
      [46, true, 0, false, ["Ferritin"], "clinic", false],
    );
    assertEquals("category" in added, false);
    assertEquals(result.row("clinic/off")["is_active"], false);
    assertEquals(result.row("clinic/old-address")["is_active"], false);
    assertEquals(result.database.tables["provider_tests"]?.length, 4);
    assertEquals(result.log["status"], "success");
    assertEquals(result.log["tests_new"], 1);
  },
);

Deno.test(
  "two orders of one sitemap give the same windows, so no product is missed",
  async () => {
    const paths = ["home/d", "home/a", "clinic/c", "home/b"];
    const rows = () => paths.map((path) => storedTest(path, path));
    const pages = Object.fromEntries(paths.map((path) => [path, page(path)]));
    const first = await run(rows(), paths, pages, {
      query: "limit=2&offset=0",
    });
    const second = await run(rows(), [...paths].reverse(), pages, {
      query: "limit=2&offset=2",
    });
    const read = (result: typeof first) =>
      (result.body["tests"] as FakeRow[]).map((test) => test["test_name"]);
    assertEquals(
      [read(first), read(second)],
      [
        ["clinic/c", "home/a"],
        ["home/b", "home/d"],
      ],
    );
  },
);

Deno.test("a run that finds a test as stored writes one stamp", async () => {
  const rows = [storedTest("home/iron", "Iron")];
  const pages = { "home/iron": page("Iron") };
  const first = await run(rows, ["home/iron"], pages);
  assertEquals(
    [first.log["tests_updated"], first.log["tests_unchanged"]],
    [1, 0],
  );
  const again = await run(rows, ["home/iron"], pages);
  assertEquals(
    [again.log["tests_updated"], again.log["tests_unchanged"]],
    [0, 1],
  );
  assertEquals(
    again.database.writes
      .filter((write) => write.table === "provider_tests")
      .map((write) => Object.keys(write.body)),
    [["last_validated_at"]],
  );
});

Deno.test(
  "an excluded product is refused by the database at a new address and name",
  async () => {
    // Its address is not on the list, so only the database can tell.
    const rows = [storedTest("home/iron", "Iron")];
    const result = await run(
      rows,
      ["home/iron", "clinic/bladder-check"],
      { "home/iron": page("Iron"), "clinic/bladder-check": page("UTI Check") },
      {
        exclusions: ["clinic/uti-test"],
        accept: (table) => table !== "provider_tests",
      },
    );
    assertEquals(
      [result.log["status"], result.log["tests_new"]],
      ["success", 0],
    );
    assertEquals(
      (result.metadata["not_added"] as FakeRow[]).map((item) => item["reason"]),
      ["on the owner's exclusion list"],
    );
  },
);

Deno.test(
  "a product shown without a price is not for sale, not a fault",
  async () => {
    const paths = ["home/a", "home/b"];
    const result = await run(
      paths.map((path) => storedTest(path, path)),
      paths,
      { "home/a": page("home/a"), "home/b": page("home/b", { price: null }) },
    );
    assertEquals([result.log["status"], result.log["errors"]], ["success", []]);
    assertEquals("last_validated_at" in result.row("home/b"), false);
  },
);

Deno.test(
  "a clinician review comes from the product's own description: stated, denied or not stated",
  async () => {
    const rows = [
      storedTest("home/silent", "Silent", { gp_review_included: true }),
      storedTest("home/stated", "Stated", { gp_review_included: null }),
      storedTest("home/denied", "Denied", { gp_review_included: true }),
    ];
    const result = await run(
      rows,
      ["home/silent", "home/stated", "home/denied"],
      {
        // A cross-sell elsewhere on the page says nothing about this product.
        "home/silent": page("Silent").replace(
          "<body>",
          "<body><p>Everyman: every result is reviewed by a doctor.</p>",
        ),
        "home/stated": page("Stated", {
          description:
            "A full check of your iron stores. Every result is reviewed by a doctor.",
        }),
        "home/denied": page("Denied", {
          description:
            "A wellness readout of your iron stores. It does not include a doctor review.",
        }),
      },
    );
    assertEquals(
      ["home/silent", "home/stated", "home/denied"].map(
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
      storedTest("home/iron", "Iron", {
        description:
          "A cross-sell's words, stored against this test by mistake.",
        description_scraped:
          "A cross-sell's words, stored against this test by mistake.",
        description_source: "scraped_verbatim",
      }),
      storedTest("home/zinc", "Zinc", {
        description:
          "Zinc &amp; copper, as it was stored before the text was decoded.",
      }),
    ];
    const result = await run(rows, ["home/iron", "home/zinc"], {
      "home/iron": page("Iron", { description: "Iron." }),
      "home/zinc": page("Zinc", {
        description:
          "Zinc &amp; copper, as Randox writes it in its own record.",
      }),
    });
    const iron = result.row("home/iron");
    assertEquals(
      [
        iron["description"],
        iron["description_scraped"],
        iron["description_source"],
      ],
      [null, null, null],
    );
    assertEquals(
      result.row("home/zinc")["description"],
      "Zinc & copper, as Randox writes it in its own record.",
    );
    assertEquals(result.metadata["without_description"], 1);
    assertEquals(
      (result.metadata["review_items"] as FakeRow[]).map(
        (item) => item["message"],
      ),
      [
        "The provider gives no description of this test, so the stored one was removed.",
      ],
    );
  },
);

Deno.test(
  "the was price is the one in Randox's product record, and only above the price",
  async () => {
    // 27 listed Randox tests held a was price equal to their price.
    const rows = ["absent", "zero", "equal", "below", "above"].map((id) =>
      storedTest(`home/${id}`, id, { original_price: 46, was_price: 46 }),
    );
    const result = await run(
      rows,
      rows.map((row) => String(row["id"])),
      {
        "home/absent": page("absent"),
        "home/zero": page("zero", { was_price: 0 }),
        "home/equal": page("equal", { was_price: 46 }),
        "home/below": page("below", { was_price: 40 }),
        "home/above": page("above", { was_price: 59 }),
      },
    );
    assertEquals(
      rows.map((row: FakeRow) => [row["original_price"], row["was_price"]]),
      [
        [null, null],
        [null, null],
        [null, null],
        [null, null],
        [59, 59],
      ],
    );
    assertEquals(result.log["status"], "success");
  },
);

Deno.test(
  "a test Randox renamed takes the name in its product record",
  async () => {
    const rows = [
      storedTest("clinic/everyman", "Everyman"),
      storedTest("home/d", "Vitamin D Quickdraw Test"),
    ];
    const result = await run(rows, ["clinic/everyman", "home/d"], {
      "clinic/everyman": page("Everyman &amp; Co Complete"),
      "home/d": page("Vitamin D QuickDraw Test"),
    });
    assertEquals(
      rows.map((row) => row.test_name),
      ["Everyman & Co Complete", "Vitamin D Quickdraw Test"],
    );
    assertEquals(result.metadata["renamed"], [
      {
        test_id: "clinic/everyman",
        from: "Everyman",
        to: "Everyman & Co Complete",
      },
    ]);
  },
);

/** Entries of "What's included" as the site writes them on 29/12/2026. */
const included = (panel: boolean, ...names: string[]) =>
  names.map((description, id) => ({
    id: `${id}`,
    description,
    is_panel: panel,
  }));
const points = (...texts: string[]) => texts.map((text) => ({ text }));

Deno.test(
  "a Randox panel is never a biomarker, and the count is the number the page states",
  async () => {
    const cases: Array<[string, string, FakeRow, unknown, number | null]> = [
      // id, name, record, expected list, expected count
      [
        "clinic/everywoman-test",
        "Everywoman Complete",
        {
          whats_included: included(true, "Bone Health", "Iron Status"),
          service_points: points(
            "Up to 150 data points linked to key health areas measured",
            "Two rounds of testing 6 months apart",
          ),
        },
        null,
        150,
      ],
      [
        "clinic/menopause-test",
        "Menopause Test",
        {
          whats_included: included(true, "Bone Health", "Iron Status"),
          service_points: points("Over 30 biomarkers measured"),
        },
        null,
        30,
      ],
      // The page names one gene fewer than it counts. Both are kept.
      [
        "clinic/bowel",
        "Bowel Cancer Risk Test",
        {
          whats_included: included(false, "APC", "Ferritin"),
          service_points: points("3 genes analysed from a simple blood sample"),
        },
        ["APC", "Ferritin"],
        3,
      ],
      // The number leaves out the two named before it.
      [
        "clinic/male",
        "Male Hormone",
        {
          whats_included: included(false, "Ferritin", "Iron"),
          service_points: points(
            "Total and free testosterone, plus 6 supporting hormones",
          ),
        },
        ["Ferritin", "Iron"],
        2,
      ],
      // The only entry is the name the test is sold under.
      [
        "clinic/amh-test",
        "AMH Test",
        { whats_included: included(true, "AMH") },
        ["AMH"],
        1,
      ],
      // Nothing is itemised: what we hold may be right, so it stays.
      ["home/bone", "Bone", { whats_included: [] }, ["Iron"], 1],
    ];
    const rows: FakeRow[] = cases.map(([id, name]) =>
      storedTest(id, name, {
        biomarkers_list: id.includes("amh") ? null : ["Iron"],
        biomarker_count: id.includes("amh") ? null : 1,
      }),
    );
    const pages = Object.fromEntries(
      cases.map(([id, name, record]) => [id, page(name, record)]),
    );
    const ids = cases.map(([id]) => id);
    const result = await run(rows, ids, pages);
    for (const [id, , , list, count] of cases)
      assertEquals(
        [
          id,
          result.row(id)["biomarkers_list"],
          result.row(id)["biomarker_count"],
        ],
        [id, list, count],
      );
    assertEquals(
      result.row("clinic/everywoman-test")["biomarkers_not_stated"],
      true,
    );
    // The word beside the number is stored, and only where there is one.
    assertEquals(
      ids.map((id) => result.row(id)["biomarker_count_qualifier"] ?? null),
      ["up to", "over", null, null, null, null],
    );
    // The next run finds every test as it is stored.
    const again = await run(rows, ids, pages);
    assertEquals(
      [again.log["tests_updated"], again.log["tests_unchanged"]],
      [0, 6],
    );
  },
);

Deno.test(
  "a result time comes from the product's record, in its own unit and range",
  async () => {
    const points = (...texts: string[]) => ({
      service_points: texts.map((text) => ({ text })),
    });
    const consultation =
      "We will contact you within 6 weeks to arrange your results consultation";
    // The sentences of the pages saved on 29/12/2026, and one worked example
    // of a time that belongs to the description.
    const cases: Array<[string, FakeRow, string | null, number | null]> = [
      [
        "clinic/amh-test",
        points("Results within 24 hours from receipt of sample at lab"),
        "Results within 24 hours",
        1,
      ],
      [
        "home/psa",
        points("Results in 2-3 working days from receipt of sample at lab"),
        "Results in 2–3 working days",
        3,
      ],
      [
        "home/gut",
        points("Results within 4-5 weeks of sample arrival at our lab"),
        "Results within 4–5 weeks",
        35,
      ],
      [
        "clinic/told",
        {
          ...points("Simple blood sample"),
          description:
            "Randox tests your blood. Your results arrive in the app within 24 hours of reaching our lab.",
        },
        "Results within 24 hours",
        1,
      ],
      // Neither a consultation nor an add-on is this test's result time.
      ["clinic/cancer", points(consultation), null, null],
      [
        "clinic/addon",
        {
          ...points("Simple blood sample"),
          addon_services: [{ description: "Results within 2 weeks" }],
        },
        null,
        null,
      ],
    ];
    const paths = cases.map(([path]) => path);
    const pages = Object.fromEntries(
      cases.map(([path, extra]) => [path, page(path, extra)]),
    );
    const first = await run(
      paths.map((path) =>
        storedTest(path, path, {
          turnaround_days_text: "Results in 3 working days",
          turnaround_days: 3,
          turnaround_unit: "days",
        }),
      ),
      paths,
      pages,
    );
    for (const [path, , text, days] of cases) {
      const row = first.row(path);
      assertEquals(
        [
          row["turnaround_days_text"],
          row["turnaround_raw"],
          row["turnaround_days"],
          row["turnaround_not_stated"],
        ],
        [text, text, days, text === null],
        path,
      );
    }
    const second = await run(
      paths.map((path) => storedTest(path, path, first.row(path))),
      paths,
      pages,
    );
    assertEquals(second.log["tests_updated"], 0);
  },
);

// The page Randox answers, with status 200, for a product it has withdrawn
// (home/food-sensitivity-test, saved on 29/12/2026).
const WITHDRAWN = `<html><head><title>Randox Health</title></head><body><app-product-page><div class="grid"><h1 _ngcontent-ng-c2603351088>Product Not Found</h1><p _ngcontent-ng-c2603351088>This product has been removed and no longer exists.</p></div></app-product-page><script id="ng-state" type="application/json">{"1":{"b":[]}}</script></body></html>`;

Deno.test(
  "a listed test Randox has withdrawn is gone, so it does not hold up the others",
  async () => {
    const result = await run(
      [storedTest("home/a", "A"), storedTest("home/b", "B")],
      ["home/a", "home/b", "home/never-listed"],
      {
        "home/a": page("A"),
        "home/b": WITHDRAWN,
        "home/never-listed": WITHDRAWN,
      },
    );
    // Not a "success", and the delisting job hides nothing of Randox's.
    assertEquals([result.log["status"], result.log["errors"]], ["success", []]);
    assertEquals(result.metadata["pages_gone"], 1);
    assertEquals("last_validated_at" in result.row("home/b"), false);
    assertEquals(
      (result.metadata["review_items"] as FakeRow[]).map((item) => [
        item["test_id"],
        item["message"],
      ]),
      [
        [
          "home/b",
          "Randox: the page no longer exists. The listing is hidden after 72 hours, once a full round of syncs has read the provider's pages.",
        ],
      ],
    );
    // A page with no product and no such words is one we could not read.
    const unread = await run(
      [storedTest("home/a", "A"), storedTest("home/b", "B")],
      ["home/a", "home/b"],
      { "home/a": page("A"), "home/b": "<html>be right back</html>" },
    );
    assertEquals(unread.log["status"], "partial");
  },
);

Deno.test(
  "records in another shape empty no stored fact, and the run says so",
  async () => {
    const paths = ["home/a", "home/b", "home/c", "home/d", "home/e"];
    const first = await run(
      paths.map((path) => storedTest(path, path)),
      paths,
      Object.fromEntries(paths.map((path) => [path, page(path)])),
    );
    const held = paths.map((path) => ({ ...first.row(path) }));
    // Randox renames three fields and marks every marker as a panel.
    const reshaped = (path: string) =>
      page(path, {
        description: undefined,
        summary: "The words are under another name now.",
        service_points: undefined,
        whats_included: [
          { id: "1", description: "Ferritin", is_panel: true },
          { id: "2", description: "Iron", is_panel: true },
        ],
      });
    const second = await run(
      held.map((row) => ({ ...row })),
      paths,
      Object.fromEntries(paths.map((path) => [path, reshaped(path)])),
    );
    for (const [index, path] of paths.entries())
      for (const column of [
        "description",
        "turnaround_days_text",
        "turnaround_days",
        "biomarkers_list",
        "biomarker_count",
      ])
        assertEquals(second.row(path)[column], held[index]?.[column], column);
    assertEquals(second.log["status"], "partial");
    assertEquals((second.log["errors"] as FakeRow[]).length, 3);
    assertEquals(
      [second.log["tests_updated"], second.log["tests_unchanged"]],
      [0, 5],
    );
  },
);

Deno.test("one absurd price at Randox is left for a person", async () => {
  const ids = ["home/a", "home/b", "home/c"];
  const result = await run(
    ids.map((id) => storedTest(id, id)),
    ids,
    Object.fromEntries(
      ids.map((id) => [id, page(id, { price: id === "home/b" ? 4000 : 46 })]),
    ),
  );
  assertEquals(
    ids.map((id) => result.row(id)["price"]),
    [46, 40, 46],
  );
  assertEquals(
    (result.metadata["review_items"] as FakeRow[]).flatMap((item) =>
      item["kind"] === "price" ? [item["test_id"]] : [],
    ),
    ["home/b"],
  );
});
