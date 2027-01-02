// The public API over a fake database. Needs no network.
import { strict as assert } from "node:assert";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

Deno.env.set("SUPABASE_URL", "https://database.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-key-for-tests");

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

/** Answers like PostgREST: filters and ranges apply, 1,000 rows at most. */
function database(tables: Tables) {
  const reads: string[] = [];
  let hits = 0;
  const answer = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const table = url.pathname.split("/").pop() ?? "";
    if (table === "rate_limit_hit" || table === "rate_limit_add") {
      const body = JSON.parse(String(init?.body));
      hits += body.p_amount ?? 1;
      return Response.json(hits <= body.p_limit);
    }
    reads.push(table);
    let rows = tables[table] ?? [];
    for (const [key, value] of url.searchParams) {
      const wanted = /^in\.\((.*)\)$/.exec(value)?.[1]?.split(",");
      if (wanted)
        rows = rows.filter((row) => wanted.includes(String(row[key])));
      if (value.startsWith("eq."))
        rows = rows.filter((row) => String(row[key]) === value.slice(3));
    }
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(
      1_000,
      Number(url.searchParams.get("limit") ?? 1_000),
    );
    const range = { "content-range": `*/${rows.length}` };
    if (init?.method === "HEAD")
      return tables["count fails"]
        ? new Response(null, { status: 500 })
        : new Response(null, { headers: range });
    // A range that starts past the last row, when the count is asked for.
    if (
      offset > rows.length &&
      new Headers(init?.headers).get("prefer")?.includes("count=")
    )
      return Response.json(
        { code: "PGRST103", message: "Requested range not satisfiable" },
        { status: 416, headers: range },
      );
    return Response.json(rows.slice(offset, offset + limit), {
      headers: range,
    });
  };
  return { reads, answer };
}

let copies = 0;
/** A fresh copy of the function: it holds answers and the biomarker list. */
async function api(tables: Tables, path: string, init?: RequestInit) {
  const handler = await captureHandler(
    () => import(`./index.ts?copy=${copies++}`),
  );
  const { answer, reads } = database(tables);
  const original = { fetch: globalThis.fetch, log: console.log };
  globalThis.fetch = (input, init) => Promise.resolve(answer(input, init));
  console.log = () => {};
  try {
    const response = await handler(
      new Request(`https://test.local/public-api${path}`, init),
    );
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text), reads };
  } finally {
    globalThis.fetch = original.fetch;
    console.log = original.log;
  }
}

const biomarker = (n: number, name = `Marker ${n}`): Row => ({
  id: `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`,
  name,
  abbreviation: null,
  synonyms: [],
  category: null,
  provider_count: 1,
  test_count: 1,
  cheapest_standalone_test_gbp: 10,
});
const offer = (
  test: string,
  marker: Row,
  cost: number,
  over: Row = {},
): Row => ({
  biomarker_id: marker.id,
  test_id: test,
  provider_id: "randox",
  provider_name: "Randox Health",
  test_name: test,
  is_addon: false,
  price_gbp: cost,
  total_expected_cost_gbp: cost,
  price_check_stale: false,
  in_stock: true,
  ...over,
});

Deno.test(
  "the biomarker directory holds every row, past the first 1,000",
  async () => {
    const all = Array.from({ length: 1_250 }, (_, i) => biomarker(i));
    const list = await api({ api_v1_biomarkers: all }, "/biomarkers");
    assert.equal(list.body.total, 1_250);
    const late = await api(
      {
        api_v1_biomarkers: [...all, biomarker(9_999, "Zonulin")],
        api_v1_biomarker_offers: [],
      },
      "/compare/biomarker?biomarker=zonulin",
    );
    assert.equal(late.body.biomarker.name, "Zonulin");
  },
);

Deno.test(
  "a broad panel is found when its offers come after the first 1,000",
  async () => {
    const [a, b] = [biomarker(1, "Ferritin"), biomarker(2, "Zinc")];
    const cheap = Array.from({ length: 1_100 }, (_, i) =>
      offer(`cheap-${i}`, a, 10),
    );
    const { body } = await api(
      {
        api_v1_biomarkers: [a, b],
        api_v1_biomarker_offers: [
          ...cheap,
          offer("panel", a, 300),
          offer("panel", b, 300),
        ],
      },
      "/compare/biomarkers?biomarkers=ferritin,zinc",
    );
    assert.equal(body.full_coverage_count, 1);
    assert.equal(body.full_coverage[0].test_id, "panel");
  },
);

Deno.test("a sold-out test says so and is not the cheapest pick", async () => {
  const marker = biomarker(1, "Ferritin");
  const offers = [
    offer("sold-out", marker, 10, { in_stock: false }),
    offer("stale", marker, 20, { price_check_stale: true }),
    offer("on-sale", marker, 30),
    offer("not-stated", marker, 40, { in_stock: null }),
  ];
  const read = async (rows: Row[]) =>
    (
      await api(
        { api_v1_biomarkers: [marker], api_v1_biomarker_offers: rows },
        "/compare/biomarker?biomarker=ferritin",
      )
    ).body;
  const body = await read(offers);
  assert.equal(body.summary.cheapest_standalone.test_id, "on-sale");
  assert.deepEqual(
    body.offers.map((o: Row) => [o.test_id, o.in_stock]),
    [
      ["sold-out", false],
      ["stale", true],
      ["on-sale", true],
      ["not-stated", null],
    ],
  );
  const only = await read(offers.slice(0, 1));
  assert.equal(only.summary.cheapest_standalone.in_stock, false);
  const tests = await api(
    {
      api_v1_tests: [
        { id: "t1", test_name: "Iron", is_addon: false, in_stock: false },
        { id: "t2", test_name: "Iron", is_addon: false },
      ],
    },
    "/tests",
  );
  assert.deepEqual(
    tests.body.results.map((t: Row) => t.in_stock),
    [false, null],
  );
});

Deno.test(
  "a provider shows its confirmed schemes and nothing the record keeps for admins",
  async () => {
    const { body, text } = await api(
      {
        api_v1_providers: [
          {
            id: "clinilabs",
            name: "Clinilabs",
            accreditation_checked_on: "2026-08-13",
            accreditation_notes: ["claimed but contradicted"],
            accreditations: [
              {
                scheme: "ukas",
                holder_name: "Clinilabs Ltd",
                holder_is_partner: false,
                reference: "27641",
                register_url: "https://www.ukas.com/x",
                evidence_url: null,
                scope: "Haematology",
                checked_on: "2026-08-13",
                note: "research note",
                status: "verified",
              },
            ],
          },
          { id: "lola-health", name: "Lola Health", accreditations: [] },
        ],
      },
      "/providers",
    );
    const [first, second] = body.results;
    assert.deepEqual(first.accreditation.schemes, [
      {
        scheme: "UKAS",
        holder: "Clinilabs Ltd",
        holder_is_partner: false,
        reference: "27641",
        register_url: "https://www.ukas.com/x",
        evidence_url: null,
        scope: "Haematology",
        checked_on: "2026-08-13",
      },
    ]);
    assert.deepEqual(
      [second.accreditation.schemes, second.accreditation.checked_on],
      [[], null],
    );
    assert.equal(/contradicted|research note/.test(text), false);
  },
);

Deno.test(
  "a database error reaches the caller as one fixed sentence",
  async () => {
    const handler = await captureHandler(
      () => import(`./index.ts?copy=${copies++}`),
    );
    const original = {
      fetch: globalThis.fetch,
      error: console.error,
      log: console.log,
    };
    globalThis.fetch = (input) =>
      Promise.resolve(
        String(input).includes("rate_limit_hit")
          ? Response.json(true)
          : Response.json(
              { message: "relation secret_table" },
              { status: 500 },
            ),
      );
    console.error = () => {};
    console.log = () => {};
    try {
      const response = await handler(
        new Request("https://test.local/public-api/providers"),
      );
      assert.equal(response.status, 500);
      assert.equal((await response.text()).includes("secret_table"), false);
    } finally {
      Object.assign(console, { error: original.error, log: original.log });
      globalThis.fetch = original.fetch;
    }
  },
);

Deno.test(
  "the two manifests the site publishes are the ones this function serves",
  async () => {
    for (const name of ["web-mcp", "mcp"]) {
      const { body } = await api({}, `/.well-known/${name}.json`);
      const published = JSON.parse(
        Deno.readTextFileSync(
          new URL(`../../../src/discovery/${name}.json`, import.meta.url),
        ),
      );
      assert.deepEqual(body, published, `src/discovery/${name}.json`);
    }
  },
);

Deno.test(
  "what a row does not say is null, and the page's own no wins over an older record",
  async () => {
    const row = (id: string, over: Row): Row => ({
      id,
      test_name: id,
      is_addon: false,
      ...over,
    });
    const { body } = await api(
      {
        api_v1_tests: [
          row("silent", { biomarkers: ["Ferritin", "Iron"] }),
          row("says yes", {
            clinical_review_stated: true,
            home_kit_available: true,
            clinic_visit_available: false,
            provider_url_verified: false,
          }),
          row("says no", {
            clinical_review_stated: false,
            clinical_review_type: "included",
          }),
        ],
      },
      "/tests",
    );
    assert.deepEqual(
      body.results.map((t: Row & Record<string, Row>) => [
        t.price.clinical_review_stated,
        t.price.clinical_review_type,
        t.sample.home_kit_available,
        t.sample.clinic_visit_available,
        t.provider_url_verified,
        t.biomarkers.count,
      ]),
      [
        // Two names are held and no number is stated: not "2".
        [null, null, null, null, null, null],
        [true, null, true, false, false, null],
        [false, "not_included", null, null, null, null],
      ],
    );
    assert.match(
      body.meta.known_limitations.join(" "),
      /Do not read null as no review/,
    );
  },
);

Deno.test(
  "a count comes with the provider's word, its unit and the foods beside it",
  async () => {
    const test = (id: string, over: Row): Row => ({
      id,
      test_name: id,
      is_addon: false,
      biomarkers: ["Ferritin"],
      ...over,
    });
    const upTo = {
      biomarker_count: 150,
      biomarker_count_qualifier: "up to",
      measurement_type: "biomarkers",
      food_count: null,
    };
    const { body } = await api(
      {
        api_v1_tests: [
          test("up-to", upTo),
          test("foods", {
            biomarker_count: null,
            biomarkers: [],
            biomarker_count_qualifier: null,
            measurement_type: "foods_and_drinks",
            food_count: 200,
          }),
          // Rows from before the three columns.
          test("plain", { biomarker_count: 1 }),
        ],
      },
      "/tests",
    );
    assert.deepEqual(
      body.results.map((t: Row) => t.biomarkers),
      [
        {
          count: 150,
          count_qualifier: "up to",
          count_unit: "biomarkers",
          food_count: null,
          panel_label: null,
          listed: ["Ferritin"],
        },
        {
          count: null,
          count_qualifier: null,
          count_unit: "foods_and_drinks",
          food_count: 200,
          panel_label: null,
          listed: [],
        },
        {
          count: 1,
          count_qualifier: null,
          count_unit: null,
          food_count: null,
          panel_label: null,
          listed: ["Ferritin"],
        },
      ],
    );
    const marker = biomarker(1);
    const compared = await api(
      {
        api_v1_biomarkers: [marker],
        api_v1_biomarker_offers: [offer("up-to", marker, 10, upTo)],
      },
      `/compare/biomarker?biomarker=${marker.id}`,
    );
    const [found] = compared.body.offers;
    assert.deepEqual(
      [found.biomarkers_in_test, found.count_qualifier, found.count_unit],
      [150, "up to", "biomarkers"],
    );
  },
);

const listing = (
  id: string,
  provider: string,
  cost: number,
  over: Row = {},
) => ({
  id,
  test_name: "Iron",
  provider_id: provider,
  provider_name: provider,
  is_addon: false,
  total_expected_cost_gbp: cost,
  price_gbp: cost,
  in_stock: true,
  ...over,
});

Deno.test(
  "compare/tests: the cheapest is on sale, though a sold-out provider costs less",
  async () => {
    const { body } = await api(
      {
        api_v1_tests: [
          listing("gone", "alpha", 10, { in_stock: false }),
          listing("stale", "beta", 20, { price_check_stale: true }),
          listing("here", "gamma", 30),
        ],
      },
      "/compare/tests?q=iron",
    );
    assert.equal(body.cheapest.id, "here");
    assert.equal(body.provider_count, 3);
  },
);

Deno.test(
  "a page past the end keeps the total of the same search",
  async () => {
    const { status, body } = await api(
      {
        api_v1_tests: [
          listing("kit", "alpha", 10, { home_kit_available: true }),
          listing("clinic", "beta", 10, { home_kit_available: false }),
        ],
      },
      "/tests?collection=home_kit&offset=50",
    );
    assert.deepEqual([status, body.total, body.results], [200, 1, []]);
  },
);

Deno.test("each request in a batch counts against the limit", async () => {
  const batch = (count: number) => ({
    method: "POST",
    body: JSON.stringify(
      Array.from({ length: count }, (_, id) => ({
        jsonrpc: "2.0",
        id,
        method: "ping",
      })),
    ),
  });
  assert.equal((await api({}, "/mcp", batch(20))).body.length, 20);
  // More than a batch may hold: said, not cut short.
  const tooLong = await api({}, "/mcp", batch(21));
  assert.deepEqual([tooLong.status, tooLong.body.error.code], [400, -32600]);

  // A batch inside a batch does not hide its calls: it is one bad request.
  const mixed = await api({}, "/mcp", {
    method: "POST",
    body: JSON.stringify([
      Array.from({ length: 50 }, () => ({
        jsonrpc: "2.0",
        id: 1,
        method: "ping",
      })),
      { jsonrpc: "2.0", method: "notifications/initialized" },
      null,
      { jsonrpc: "2.0", id: 7, method: "ping" },
    ]),
  });
  assert.deepEqual(
    mixed.body.map((reply: { id: unknown; error?: { code: number } }) => [
      reply.id,
      reply.error?.code,
    ]),
    [
      [null, -32600],
      [null, -32600],
      [7, undefined],
    ],
  );

  const handler = await captureHandler(
    () => import(`./index.ts?copy=${copies++}`),
  );
  const { answer } = database({});
  const original = { fetch: globalThis.fetch, log: console.log };
  globalThis.fetch = (input, init) => Promise.resolve(answer(input, init));
  console.log = () => {};
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const response = await handler(
        new Request("https://test.local/public-api/mcp", batch(20)),
      );
      await response.body?.cancel();
      statuses.push(response.status);
    }
    // 120 a minute is six batches of twenty.
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 429]);
  } finally {
    globalThis.fetch = original.fetch;
    console.log = original.log;
  }
});

Deno.test(
  "a total that leaves the blood draw out says so and is ranked with the draw",
  async () => {
    const marker = biomarker(1, "Ferritin");
    const fee = (type: string, amount: number | null) => ({
      collection_fee_type: type,
      collection_fee_gbp: amount,
    });
    const { body } = await api(
      {
        api_v1_biomarkers: [marker],
        api_v1_biomarker_offers: [
          offer("no-fee-stated", marker, 5, fee("varies", null)),
          offer("own-draw", marker, 19, fee("self_arranged", 35)),
          offer("all-in", marker, 40, fee("fixed", 10)),
        ],
      },
      "/compare/biomarker?biomarker=ferritin",
    );
    assert.equal(body.summary.cheapest_standalone.test_id, "all-in");
    assert.deepEqual(
      body.offers.map((o: Row) => [
        o.test_id,
        o.total_expected_cost_gbp,
        o.collection_fee_type,
        o.collection_fee_gbp,
      ]),
      [
        ["no-fee-stated", 5, "varies", null],
        ["own-draw", 19, "self_arranged", 35],
        ["all-in", 40, "fixed", 10],
      ],
    );
  },
);

Deno.test(
  "one test for several biomarkers: the first is the cheapest with the blood taken",
  async () => {
    const [a, b] = [biomarker(1, "Ferritin"), biomarker(2, "Zinc")];
    const both = (name: string, cost: number, over: Row = {}) => [
      offer(name, a, cost, over),
      offer(name, b, cost, over),
    ];
    const { body, text } = await api(
      {
        api_v1_biomarkers: [a, b],
        api_v1_biomarker_offers: [
          ...both("no-fee-stated", 20, { collection_fee_type: "varies" }),
          ...both("draw-extra", 30, {
            collection_fee_type: "self_arranged",
            collection_fee_gbp: 35,
          }),
          ...both("all-in", 50, { collection_fee_type: "included" }),
        ],
      },
      "/compare/biomarkers?biomarkers=ferritin,zinc",
    );
    assert.deepEqual(
      body.full_coverage.map((t: Row) => t.test_id),
      ["all-in", "draw-extra", "no-fee-stated"],
    );
    assert.equal(/"row"/.test(text), false);
  },
);

Deno.test("an eleventh biomarker is refused, not dropped", async () => {
  const names = Array.from({ length: 11 }, (_, i) => `marker ${i}`);
  const { status, body } = await api(
    { api_v1_biomarkers: names.map((name, i) => biomarker(i, name)) },
    `/compare/biomarkers?biomarkers=${encodeURIComponent(names.join(","))}`,
  );
  assert.equal(status, 400);
  assert.equal(body.error.code, "too_many_biomarkers");
});

Deno.test(
  "a page past the end whose count fails is an error, not a null total",
  async () => {
    const original = console.error;
    console.error = () => {};
    try {
      const { status, body } = await api(
        {
          api_v1_tests: [{ id: "a", test_name: "a", is_addon: false }],
          "count fails": [{}],
        },
        "/tests?offset=50",
      );
      assert.equal(status, 500);
      assert.equal(body.error.code, "internal_error");
    } finally {
      console.error = original;
    }
  },
);

Deno.test("a list that names a panel comes with the words for it", async () => {
  const words = "5 tests listed, including 1 panel";
  const marker = biomarker(1);
  const tables = {
    api_v1_tests: [
      {
        id: "p",
        test_name: "p",
        is_addon: false,
        biomarkers: ["Full Blood Count"],
        biomarker_count: 5,
        panel_label: words,
      },
    ],
    api_v1_biomarkers: [marker],
    api_v1_biomarker_offers: [offer("p", marker, 10, { panel_label: words })],
  };
  const list = await api(tables, "/tests");
  assert.equal(list.body.results[0].biomarkers.panel_label, words);
  const found = await api(tables, `/compare/biomarker?biomarker=${marker.id}`);
  assert.equal(found.body.offers[0].panel_label, words);
});
