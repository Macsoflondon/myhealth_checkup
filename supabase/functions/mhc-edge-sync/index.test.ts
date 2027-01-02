// The EDGE sync from its entry point, against made-up pages in the shape of
// the live ones read on 29/12/2026. Needs no network once imports are cached.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  fakeDatabase,
  type FakeRow,
  SYNC_SECRET,
  syncRequest,
  withFakeNetwork,
} from "../_shared/testing/fake-database.ts";

const handler = await captureHandler(() => import("./index.ts"));
const ORIGIN = "https://www.sportsbloodtests.co.uk";
const PROVIDER = "sports-blood-tests";
const RUNNER = "/blood-tests/runners/runner-male/";
const REDS = "/blood-tests/hormones/myform-reds/";
const NEW = "/blood-tests/cyclists/cyclist-new/";

const productPage = (
  name: string,
  price: string,
  time: { beside?: string; list?: string } = {},
) => `<nav>Build your own from £35</nav><h1>${name}</h1>
<p>${name}, in the provider's own words.</p><section>
<p id="p-price-normal">${price} <span>per test</span></p>
${time.beside ? `<p class="mb-0">${time.beside}</p>` : ""}</section>
<ul>${time.list ? `<li><i></i>${time.list}, once your blood sample arrives at the lab</li>` : ""}</ul>
<div class="biomarker-content"><ul><li>Ferritin</li><li>Vitamin D</li></ul></div>
<div class="biomarker-pill"><span>2</span></div>
<p class="mb-0">Results in 1 working day</p>`;

const stored = (path: string, extra: FakeRow = {}): FakeRow => ({
  id: path,
  provider_id: PROVIDER,
  provider_test_id: `${PROVIDER}-${path.split("/").at(-2)}`,
  test_name: path,
  url: ORIGIN + path,
  price: 100,
  is_active: true,
  data_status: "complete",
  sample_type: "Finger-prick",
  turnaround_raw: "Results within 2 working days",
  turnaround_days_text: "Results within 2 working days",
  turnaround_days: 2,
  turnaround_hours: 48,
  turnaround_unit: "days",
  turnaround_not_stated: false,
  ...extra,
});

async function run(
  pages: Record<string, string | number>,
  tests: FakeRow[] = [stored(RUNNER), stored(REDS)],
  query = `provider=${PROVIDER}`,
  options: { changes?: FakeRow[]; robots?: string } = {},
) {
  const database = fakeDatabase({
    provider_tests: tests,
    scrape_runs: [],
    product_change_log: options.changes ?? [],
  });
  const asked: string[] = [];
  const index = Object.keys(pages)
    .filter((path) => typeof pages[path] === "string")
    .map((path) => `<a href="${path}">Test</a>`)
    .join("");
  const response = await withFakeNetwork(
    database,
    (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === "/robots.txt")
        return new Response(options.robots ?? "User-agent: *\nAllow: /");
      asked.push(pathname);
      const page = pathname === "/blood-tests/" ? index : pages[pathname];
      if (typeof page === "number") return new Response("", { status: page });
      return page === undefined ? null : new Response(page);
    },
    () => handler(syncRequest(query)),
  );
  return {
    status: response.status,
    body: await response.json(),
    tests: database.tables["provider_tests"] ?? [],
    runs: database.tables["scrape_runs"] ?? [],
    writes: database.writes,
    database,
    asked,
  };
}
const time = (row: FakeRow | undefined) => [
  row?.["turnaround_raw"],
  row?.["turnaround_days_text"],
  row?.["turnaround_days"],
  row?.["turnaround_hours"],
  row?.["turnaround_unit"],
  row?.["turnaround_not_stated"],
];

Deno.test("a run stores each price and the result time stated", async () => {
  const { status, body, tests, runs } = await run({
    [RUNNER]: productPage("Male Runners", "£129", {
      beside: "Results in 2 working days",
      list: "Results within 2 working days",
    }),
    [REDS]: productPage("RED-S", "£1,129.50", {
      beside: "Results in 3 working days",
      list: "Results within 3-5 working days",
    }),
  });
  assertEquals(status, 200);
  assertEquals(body, {
    ok: true,
    provider: PROVIDER,
    tests_seen: 2,
    tests_new: 0,
    tests_updated: 2,
    tests_deactivated: 0,
    errors: [],
  });
  assertEquals(
    tests.map((row) => [row["price"], row["base_price"], row["is_active"]]),
    [
      [129, 129, true],
      [1129.5, 1129.5, true],
    ],
  );
  assertEquals(time(tests[0]), [
    "Results within 2 working days",
    "Results within 2 working days",
    2,
    48,
    "days",
    false,
  ]);
  assertEquals(time(tests[1]), [
    "Results within 3-5 working days",
    "Results within 3-5 working days",
    5,
    120,
    "days",
    false,
  ]);
  // Fields the page does not give stay as they are.
  assertEquals(tests[0]?.["sample_type"], "Finger-prick");
  assertEquals(
    [runs[0]?.["scraper_function"], runs[0]?.["status"], runs.length],
    ["mhc-edge-sync", "success", 1],
  );
});

Deno.test(
  "a page with no result time, or a new test, never empties a stored field",
  async () => {
    const { status, body, tests } = await run({
      [RUNNER]: productPage("Male Runners", "£129"),
      [REDS]: productPage("RED-S", "£129", {
        list: "Results in 4 working days",
      }),
      [NEW]: productPage("New Cyclist", "£99"),
    });
    assertEquals([status, body.tests_new, body.tests_updated], [200, 1, 2]);
    const [runner, reds, added] = tests;
    assertEquals(time(runner), time(stored(RUNNER)));
    assertEquals(runner?.["data_status"], "complete");
    assertEquals(reds?.["turnaround_days"], 4);
    assertEquals(reds?.["data_status"], "complete");
    // Not stated stays not stated: no default, no other card's time.
    assertEquals(added?.["turnaround_days_text"], undefined);
    assertEquals(
      [added?.["provider_test_id"], added?.["data_status"]],
      [`${PROVIDER}-cyclist-new`, "partial"],
    );
  },
);

Deno.test(
  "a doctor's review is stored as the list of what is included states it",
  async () => {
    // The list and the card below it as on the pages saved on 29/12/2026.
    const page = (...entries: string[]) =>
      productPage("Male Runners", "£129", {}).replace(
        "<ul></ul>",
        `<ul class="remove-marker">${entries
          .map((entry) => `<li><i class="fa-check"></i>${entry}</li>`)
          .join("")}</ul>`,
      ) +
      `<p>Once the blood sample has been analysed one of our doctors will review your results.</p>
       <h2>Other Sports Tests</h2><p class="mb-0">Sports doctor review</p>`;
    const time =
      "Results within 2 working days, once your blood sample arrives at the lab";
    const reviewAfter = async (html: string, held: boolean | null) => {
      const { tests } = await run({ [RUNNER]: html }, [
        stored(RUNNER, { gp_review_included: held }),
      ]);
      return tests[0]?.["gp_review_included"];
    };
    const stating = page(time, "A review by a sports doctor");
    assertEquals(await reviewAfter(stating, null), true);
    // The list is there and leaves it out: not stated, whatever a card says.
    assertEquals(await reviewAfter(page(time), true), null);
    assertEquals(
      await reviewAfter(page(time, "Add a review by a sports doctor"), null),
      null,
    );
    // No such list: the page was not read for it, and a stored answer stays.
    assertEquals(await reviewAfter(page(), true), true);
  },
);

Deno.test("the count is never below the names shown", async () => {
  const page = productPage("Male Runners", "£129");
  const listOf = async (html: string) => {
    const { tests } = await run({ [RUNNER]: html }, [
      stored(RUNNER, { biomarkers_list: ["Ferritin"], biomarker_count: 1 }),
    ]);
    return [tests[0]?.["biomarkers_list"], tests[0]?.["biomarker_count"]];
  };
  const named = ["Ferritin", "Vitamin D"];
  assertEquals(await listOf(page), [named, 2]);
  assertEquals(await listOf(page.replace("<span>2<", "<span>1<")), [named, 2]);
  assertEquals(await listOf(page.replace("<span>2<", "<span>5<")), [named, 5]);
  // The page's number is gone and its list has grown.
  assertEquals(await listOf(page.replace("biomarker-pill", "x")), [named, 2]);
  // The database takes a menu word out of a stored list, so none is sent.
  assertEquals(
    await listOf(
      page.replace("<li>Ferritin<", "<li>Thyroid</li><li>Ferritin<"),
    ),
    [named, 2],
  );
});

Deno.test("only a page that is gone switches a test off", async () => {
  const pages = { [RUNNER]: productPage("Male Runners", "£129") };
  for (const [answer, active] of [
    [404, false],
    [410, false],
    [500, true],
  ] as const) {
    const { tests, body } = await run({ ...pages, [REDS]: answer });
    assertEquals(tests[1]?.["is_active"], active);
    assertEquals(body.tests_deactivated, active ? 0 : 1);
  }
});

Deno.test(
  "a page without its price stops the run with nothing written",
  async () => {
    const { status, body, writes, runs } = await run({
      [RUNNER]: "<h1>Male Runners</h1><p>From £35</p>",
    });
    assertEquals([status, body.ok], [502, false]);
    assertEquals(
      writes.filter(({ table }) => table === "provider_tests"),
      [],
    );
    assertEquals(runs[0]?.["status"], "error");
  },
);

Deno.test("a dry run reads and writes nothing", async () => {
  const { status, body, writes } = await run(
    { [RUNNER]: productPage("Male Runners", "£129") },
    undefined,
    `provider=${PROVIDER}&dry=1`,
  );
  assertEquals(status, 200);
  assertEquals(body, {
    dry: true,
    tests: [{ name: "Male Runners", price: 129, url: ORIGIN + RUNNER }],
  });
  assertEquals(writes, []);
});

Deno.test("only the sync secret header opens it", async () => {
  const database = fakeDatabase({ provider_tests: [stored(RUNNER)] });
  let asked = 0;
  const ask = (request: Request) =>
    withFakeNetwork(
      database,
      () => {
        asked++;
        return null;
      },
      () => handler(request),
    );
  const url = `https://test.local/?provider=${PROVIDER}`;
  const wrong = [
    new Request(url),
    new Request(url, { headers: { "x-mhc-sync-secret": "wrong" } }),
    new Request(url, { headers: { authorization: `Bearer ${SYNC_SECRET}` } }),
    new Request(`${url}&secret=${SYNC_SECRET}`, {
      headers: { "x-mhc-sync-secret": SYNC_SECRET },
    }),
  ];
  for (const request of wrong) assertEquals((await ask(request)).status, 401);
  assertEquals((await ask(syncRequest("provider=medichecks"))).status, 400);
  assertEquals([asked, database.writes.length], [0, 0]);
});

Deno.test(
  "a frozen sync reads no page, writes nothing and is logged with why",
  async () => {
    const database = fakeDatabase(
      { provider_tests: [stored(RUNNER)], edge_function_logs: [] },
      { frozen: true },
    );
    let asked = 0;
    const response = await withFakeNetwork(
      database,
      () => {
        asked++;
        return null;
      },
      async () => {
        const answer = await handler(syncRequest(`provider=${PROVIDER}`));
        // The log row is written after the answer.
        await new Promise((resolve) => setTimeout(resolve, 20));
        return answer;
      },
    );
    assertEquals(response.status, 423);
    assertEquals([asked, database.writes.length], [0, 0]);
    assertEquals(
      (database.tables["edge_function_logs"] ?? []).map((row) => [
        row["function_name"],
        row["triggered_by"],
        row["status"],
        row["error_message"],
      ]),
      [
        [
          "mhc-edge-sync",
          "cron",
          "error",
          // The sentence alone: the call log no longer puts a status code before it.
          "An admin has frozen the price syncs in Crux Control, Clinical safety. Nothing was read or written.",
        ],
      ],
    );
  },
);

Deno.test("a second run with the same pages writes no test", async () => {
  const pages = {
    [RUNNER]: productPage("Male Runners", "£129", {
      list: "Results within 2 working days",
    }),
    [REDS]: productPage("RED-S", "£129", { list: "Results in 4 working days" }),
  };
  const first = await run(pages, [
    stored(RUNNER),
    // The database's rule put this test in another section than its address.
    stored(REDS, { canonical_category: "mens-health" }),
  ]);
  assertEquals(first.body.tests_updated, 2);
  assertEquals(first.tests[1]?.["canonical_category"], "mens-health");
  // numeric columns can come back as text.
  const held = first.tests.map((row) => ({ ...row, price: "129.00" }));
  const second = await run(pages, held);
  assertEquals(second.body, {
    ok: true,
    provider: PROVIDER,
    tests_seen: 2,
    tests_new: 0,
    tests_updated: 0,
    tests_deactivated: 0,
    errors: [],
  });
  assertEquals(second.runs[0]?.["tests_unchanged"], 2);
  // One statement marks both as checked, and nothing else is written.
  const writes = second.writes.filter(({ table }) => table !== "scrape_runs");
  assertEquals(
    writes.map(({ table, method, ids, body }) => [
      table,
      method,
      ids.length,
      Object.keys(body),
    ]),
    [["provider_tests", "PATCH", 2, ["scraped_at"]]],
  );
  // One price moves: that test alone is written.
  const third = await run(
    {
      ...pages,
      [RUNNER]: productPage("Male Runners", "£125", {
        list: "Results within 2 working days",
      }),
    },
    second.tests,
  );
  assertEquals(third.body.tests_updated, 1);
  assertEquals(
    third.tests.map((row) => Number(row["price"])),
    [125, 129],
  );
});

Deno.test(
  "a test a person switched off stays off; one a job switched off comes back",
  async () => {
    const pages = {
      [RUNNER]: productPage("Male Runners", "£129"),
      [REDS]: productPage("RED-S", "£129"),
    };
    const off = () => [
      stored(RUNNER, { is_active: false }),
      stored(REDS, { is_active: false }),
    ];
    const change = (id: string, change_type: string) => ({
      provider_id: PROVIDER,
      provider_test_id: id,
      change_type,
      created_at: "2026-12-01T00:00:00Z",
    });
    const { tests, body, runs, database } = await run(pages, off(), undefined, {
      changes: [
        change(RUNNER, "delisted_manual"),
        change(REDS, "delisted_auto"),
      ],
    });
    assertEquals(
      tests.map((row) => [row["is_active"], row["price"]]),
      [
        [false, 100],
        [true, 129],
      ],
    );
    assertEquals([body.ok, body.tests_updated], [true, 1]);
    const items = (runs[0]?.["metadata"] as FakeRow)["review_items"];
    assertEquals(
      (items as FakeRow[]).map((item) => item["test_id"]),
      [RUNNER],
    );
    const log = database.tables["product_change_log"] ?? [];
    assertEquals(
      log.slice(2).map((row) => [row["provider_test_id"], row["change_type"]]),
      [[REDS, "relisted_auto"]],
    );
    // Hidden before logging began: nobody can say who, so it stays off.
    const unknown = await run(pages, off());
    assertEquals(
      unknown.tests.map((row) => row["is_active"]),
      [false, false],
    );
  },
);

Deno.test(
  "a test whose page is gone leaves a record of who switched it off",
  async () => {
    const { database, tests } = await run({
      [RUNNER]: productPage("Male Runners", "£129"),
      [REDS]: 404,
    });
    assertEquals(tests[1]?.["is_active"], false);
    assertEquals(
      (database.tables["product_change_log"] ?? []).map((row) => [
        row["provider_test_id"],
        row["change_type"],
        row["changed_by"],
        row["new_value"],
      ]),
      [
        [
          REDS,
          "delisted_auto",
          "mhc-edge-sync",
          { is_active: false, reason: "the page does not exist" },
        ],
      ],
    );
  },
);

Deno.test("robots.txt is read first and obeyed", async () => {
  const pages = { [RUNNER]: productPage("Male Runners", "£129") };
  const closed = await run(pages, undefined, undefined, {
    robots: "User-agent: *\nDisallow: /blood-tests/",
  });
  assertEquals([closed.status, closed.asked], [502, []]);
  assertEquals(
    closed.body.errors[0],
    "the provider's robots.txt asks automated readers not to open it",
  );
  // A group that names us counts, though our full name starts with Mozilla.
  const named = await run(pages, undefined, undefined, {
    robots:
      "User-agent: *\nAllow: /\n\nUser-agent: myhealthcheckup-sync\nDisallow: /",
  });
  assertEquals(named.asked, []);
});

Deno.test(
  "a failure is answered in our own words, never the error's",
  async () => {
    const secret = "connect ECONNREFUSED 10.0.0.7 at Object.<anonymous>";
    const answerOf = async (
      site: (request: Request) => Response,
      tests: FakeRow[] = [stored(RUNNER)],
      failing: string[] = [],
    ) => {
      const database = fakeDatabase(
        { provider_tests: tests, scrape_runs: [] },
        { failing },
      );
      const response = await withFakeNetwork(
        database,
        (request) =>
          new URL(request.url).pathname === "/robots.txt"
            ? new Response("")
            : site(request),
        () => handler(syncRequest(`provider=${PROVIDER}`)),
      );
      const text = await response.text();
      assertEquals(response.status, 502);
      assertEquals(text.includes("ECONNREFUSED"), false);
      assertEquals(
        JSON.stringify(database.tables["scrape_runs"]).includes("ECONNREFUSED"),
        false,
      );
      return JSON.parse(text).error;
    };
    assertEquals(
      await answerOf(() => {
        throw new Error(secret);
      }),
      `EDGE did not answer in full: ${ORIGIN}/blood-tests/`,
    );
    assertEquals(
      await answerOf(() => new Response("", { status: 403 })),
      `the provider refused to show us the page: ${ORIGIN}/blood-tests/`,
    );
    assertEquals(
      await answerOf((request) =>
        new URL(request.url).pathname === "/blood-tests/"
          ? new Response(`<a href="${RUNNER}">Test</a>`)
          : new Response("<h1>No price</h1>"),
      ),
      `The page has no test name or no price: ${ORIGIN}${RUNNER}`,
    );
    assertEquals(
      await answerOf(() => new Response(""), [], ["provider_tests"]),
      "The stored EDGE tests could not be read",
    );
    assertEquals(
      await answerOf(
        () => new Response(`<a href="${RUNNER}">Test</a>`),
        [stored(RUNNER, { is_active: false })],
        ["product_change_log"],
      ),
      "The record of who switched the hidden EDGE tests off could not be read",
    );
  },
);

Deno.test(
  "prices in another unit stop the run before anything is written",
  async () => {
    const tests = [stored(RUNNER, { price: 99 }), stored(REDS, { price: 120 })];
    const { status, runs, body, database } = await run(
      {
        [RUNNER]: productPage("Male Runners", "£9900"),
        [REDS]: productPage("RED-S", "£12000"),
        [NEW]: productPage("New", "£9900"),
      },
      tests,
    );
    assertEquals(status, 502);
    assertEquals(
      (database.tables["provider_tests"] ?? []).map((row) => row["price"]),
      [99, 120],
    );
    assertEquals([runs[0]?.["status"], runs[0]?.["tests_new"]], ["error", 0]);
    assertEquals(
      String(body["error"]).startsWith("2 of 2 prices are over 3 times"),
      true,
    );
  },
);

Deno.test(
  "a test at a new address is followed, never added twice",
  async () => {
    const MOVED = "/blood-tests/running/runner-male/";
    const named = (extra: FakeRow = {}) =>
      stored(RUNNER, {
        test_name: "Male Runners",
        provider_test_id: `${PROVIDER}-blood-test-for-male-runners`,
        ...extra,
      });
    // The old address may answer, as a redirect does, or be gone.
    for (const old of [404, 200]) {
      const { tests, body, database } = await run(
        {
          [MOVED]: productPage("Male Runners", "£129"),
          [REDS]: productPage("RED-S", "£129"),
          [RUNNER]: old,
        },
        [named(), stored(REDS)],
      );
      assertEquals(
        tests.map((row) => [row["id"], row["url"], row["is_active"]]),
        [
          [RUNNER, ORIGIN + MOVED, true],
          [REDS, ORIGIN + REDS, true],
        ],
      );
      assertEquals(
        [tests[0]?.["test_name"], body.tests_new],
        ["Male Runners", 0],
      );
      assertEquals(database.tables["product_change_log"], []);
    }
    // A person's decision goes with it.
    const off = await run({ [MOVED]: productPage("Male Runners", "£129") }, [
      named({ is_active: false }),
    ]);
    assertEquals(
      off.tests.map((row) => [row["is_active"], row["price"]]),
      [[false, 100]],
    );
    // A test that is still at its own address keeps it: this is another one.
    const both = await run(
      {
        [RUNNER]: productPage("Male Runners", "£100"),
        [MOVED]: productPage("Male Runners", "£129"),
      },
      [named()],
    );
    assertEquals([both.tests.length, both.tests[0]?.["price"]], [2, 100]);
  },
);

Deno.test(
  "a review most pages stop naming at once stays, and the run says so",
  async () => {
    const paths = ["a", "b", "c", "d", "e"].map(
      (slug) => `/blood-tests/runners/${slug}/`,
    );
    const page = (review: string) =>
      productPage("Runners", "£129", {
        list: "Results within 2 working days",
      }).replace("<ul><li>", `<ul><li>${review}</li><li>`);
    const claims = async (reworded: number) => {
      const ran = await run(
        Object.fromEntries(
          paths.map((path, at) => [
            path,
            page(
              at < reworded ? "Our doctor's notes" : "Doctor review",
            ).replace(">Runners<", `>${path}<`),
          ]),
        ),
        paths.map((path) => stored(path, { gp_review_included: true })),
      );
      return [
        ran.status,
        ran.runs[0]?.["status"],
        ran.tests.map((row) => row["gp_review_included"]),
        ran.tests.map((row) => row["price"]),
      ];
    };
    const prices = [129, 129, 129, 129, 129];
    assertEquals(await claims(5), [
      200,
      "partial",
      [true, true, true, true, true],
      prices,
    ]);
    // A few pages that stop have changed.
    assertEquals(await claims(2), [
      200,
      "success",
      [null, null, true, true, true],
      prices,
    ]);
  },
);

Deno.test(
  "one absurd EDGE price is not written, and the test stays listed",
  async () => {
    const { tests, runs, status, database } = await run(
      {
        [RUNNER]: productPage("Male Runners", "£12900"),
        [REDS]: productPage("RED-S", "£129"),
        [NEW]: productPage("New", "£99"),
      },
      [
        stored(RUNNER, { is_active: false }),
        stored(REDS),
        stored(NEW, { price: 99 }),
      ],
      undefined,
      {
        changes: [
          {
            provider_id: PROVIDER,
            provider_test_id: RUNNER,
            change_type: "delisted_auto",
            created_at: "2026-12-01T00:00:00Z",
          },
        ],
      },
    );
    assertEquals(status, 200);
    assertEquals(
      tests.map((row) => [row["price"], row["is_active"]]),
      [
        [100, false],
        [129, true],
        [99, true],
      ],
    );
    // It did not come back, so no record says so.
    assertEquals(database.tables["product_change_log"]?.length, 1);
    const items = (runs[0]?.["metadata"] as FakeRow)[
      "review_items"
    ] as FakeRow[];
    assertEquals(
      items.map((item) => [item["kind"], item["test_id"]]),
      [["price", RUNNER]],
    );
  },
);
