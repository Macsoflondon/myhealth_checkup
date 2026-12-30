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
      ...extra,
    },
  })}</script></head><body><p>From £999</p><p>Results within 2 to 3 days</p></body></html>`;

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
  } = {},
) {
  const database = fakeDatabase({
    provider_tests: rows,
    provider_test_exclusions: (options.exclusions ?? []).map(
      (product_path) => ({ provider_id: "randox", product_path }),
    ),
    biomarker_hub: [
      { id: "h1", name: "Ferritin", synonyms: [], status: "active" },
    ],
    scrape_runs: options.runs ?? [],
  });
  const response = await withFakeNetwork(
    database,
    (request) => {
      if (request.url.endsWith("/sitemap.xml"))
        return options.sitemap
          ? new Response("", { status: options.sitemap })
          : new Response(
              `<urlset>${paths.map((path) => `<url><loc>${ORIGIN}/${path}</loc></url>`).join("")}</urlset>`,
            );
      const found = pages[request.url.replace(`${ORIGIN}/`, "")];
      return typeof found === "string"
        ? new Response(found)
        : new Response("", { status: found ?? 404 });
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
  "price and stock come from the product's own record, and a stored list is kept",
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
    assertEquals(row["biomarkers_list"], ["Ferritin", "Iron"]);
    assertEquals(
      row["turnaround_days_text"],
      "Results typically within 2–3 days",
    );
    assertEquals(result.log["status"], "success");
    assertEquals((result.metadata["biomarker_check"] as FakeRow)["differ"], 1);
    assertEquals(
      (result.metadata["review_items"] as FakeRow[]).map(
        (item) => item["kind"],
      ),
      ["stock", "biomarkers"],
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
        "The run failed: the page answered HTTP 429 (",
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
        added["lab_ukas_accredited"],
      ],
      [46, true, 0, false, ["Ferritin"], "clinic", true],
    );
    assertEquals("category" in added, false);
    assertEquals(result.row("clinic/off")["is_active"], false);
    assertEquals(result.row("clinic/old-address")["is_active"], false);
    assertEquals(result.database.tables["provider_tests"]?.length, 4);
    assertEquals(result.log["status"], "success");
    assertEquals(result.log["tests_new"], 1);
  },
);
