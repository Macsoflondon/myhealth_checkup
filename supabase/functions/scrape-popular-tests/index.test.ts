// What the job writes, on fake pages and a fake database. The rule under test:
// labels only. Prices, links, pictures and descriptions belong to the price
// sync.
import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));

const MEDICHECKS = `<div id="shopify-section-template--1__product-grid">
  <a href="/products/optimal-health-blood-test">£1.00</a><a href="/products/ultimate-performance-blood-test">£2.00</a></div>`;
const GOODBODY = `<section id="shopify-section-1"><h2>Our Best Selling Tests</h2>
  <a href="/products/premium-complete-blood-test">£3.00</a></section>`;
const LOLA = `<a href="/products/peak-insights"><span data-ui="badge">Most ordered</span>£190</a><a href="/products/vital-check">£145</a>`;

const CATALOGUE: Record<string, unknown[]> = {
  medichecks: [
    {
      id: "m1",
      test_name: "Optimal Health",
      url: "https://www.medichecks.com/products/optimal-health-blood-test",
      is_popular: true,
      popularity_rank: 1,
    },
    {
      id: "m2",
      test_name: "Ultimate Performance",
      url: "https://www.medichecks.com/products/ultimate-performance-blood-test",
      is_popular: false,
      popularity_rank: null,
    },
  ],
  "goodbody-clinic": [
    {
      id: "g1",
      test_name: "Premium Complete",
      url: "https://goodbodyclinic.com/products/premium-complete-blood-test",
      is_popular: false,
      popularity_rank: null,
    },
  ],
  "lola-health": [
    {
      id: "l1",
      test_name: "Peak Insights 70",
      url: "https://lolahealth.com/products/peak-insights",
      is_popular: true,
      popularity_rank: 2,
    },
  ],
};

interface Answer {
  success?: boolean;
  error?: string;
  providers?: { provider: string; matched: number }[];
}

interface Write {
  query: string;
  body: Record<string, unknown>;
}

async function run(
  pages: Partial<Record<"medichecks" | "goodbody" | "lola", Response>>,
  /** A provider whose listed tests cannot be read. */
  unreadable = "",
) {
  const writes: Write[] = [];
  const fetched: string[] = [];
  let status = 0;
  let body: Answer = {};
  await withFakeSupabase(
    {},
    async () => {
      const faked = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const req = input instanceof Request ? input : new Request(input, init);
        const url = new URL(req.url);
        if (url.hostname === "api.firecrawl.dev") {
          const target = ((await req.json()) as { url: string }).url;
          fetched.push(target);
          const page = target.includes("medichecks")
            ? pages.medichecks
            : pages.goodbody;
          if (!page) return new Response("no", { status: 500 });
          return page.ok
            ? Response.json({
                success: true,
                data: {
                  rawHtml: await page.text(),
                  metadata: { statusCode: 200 },
                },
              })
            : page;
        }
        if (url.hostname === "lolahealth.com") {
          fetched.push(req.url);
          return pages.lola ?? new Response("no", { status: 500 });
        }
        if (url.pathname.endsWith("/rest/v1/provider_tests")) {
          if (req.method === "GET") {
            const provider = (
              url.searchParams.get("provider_id") ?? ""
            ).replace("eq.", "");
            if (unreadable !== "" && provider === unreadable)
              return Response.json(
                { message: 'relation "secret_table" is gone', code: "42P01" },
                { status: 400 },
              );
            return Response.json(CATALOGUE[provider] ?? []);
          }
          writes.push({
            query: decodeURIComponent(url.search),
            body: await req.json(),
          });
          // Only a write for one test or one provider, not the first sweep.
          if (unreadable === "writes" && !url.search.includes("not.in"))
            return Response.json(
              { message: 'relation "secret_table" is locked', code: "55P03" },
              { status: 400 },
            );
          return new Response(null, { status: 204 });
        }
        return faked(input, init);
      };
      const response = await handler(
        new Request("https://test.local/scrape-popular-tests", {
          method: "POST",
          headers: { Authorization: `Bearer ${SERVICE_KEY}` },
          body: "{}",
        }),
      );
      status = response.status;
      body = (await response.json()) as Answer;
    },
    { FIRECRAWL_API_KEY: "firecrawl-key-for-tests" },
  );
  return { writes, fetched, status, body };
}

const html = (text: string) =>
  new Response(text, { headers: { "Content-Type": "text/html" } });

Deno.test("only the two label columns are ever written", async () => {
  const { writes, status, body } = await run({
    medichecks: html(MEDICHECKS),
    goodbody: html(GOODBODY),
    lola: html(LOLA),
  });
  assertEquals(status, 200, JSON.stringify(body));
  assert(writes.length > 0);
  for (const { body: written } of writes)
    assertEquals(Object.keys(written).sort(), [
      "is_popular",
      "popularity_rank",
    ]);
});

Deno.test(
  "labels follow the provider's order and unchanged rows are not rewritten",
  async () => {
    const { writes, body } = await run({
      medichecks: html(MEDICHECKS),
      goodbody: html(GOODBODY),
      lola: html(LOLA),
    });
    const labelled = writes
      .filter((w) => w.body.is_popular === true)
      .map((w) => [w.query, w.body.popularity_rank])
      .sort();
    assertEquals(labelled, [
      ["?id=eq.g1", 1],
      ["?id=eq.l1", 1],
      ["?id=eq.m2", 2],
    ]);
    assertEquals(
      body.providers?.map((p) => [p.provider, p.matched]),
      [
        ["medichecks", 2],
        ["goodbody-clinic", 1],
        ["lola-health", 1],
      ],
    );
  },
);

Deno.test("providers without a best-seller list hold no labels", async () => {
  const { writes, fetched } = await run({
    medichecks: html(MEDICHECKS),
    goodbody: html(GOODBODY),
    lola: html(LOLA),
  });
  assert(
    writes.some(
      (w) =>
        w.body.is_popular === false &&
        w.query.includes(
          "provider_id=not.in.(medichecks,goodbody-clinic,lola-health)",
        ),
    ),
  );
  assertEquals(
    fetched.some((url) => url.includes("londonmedicallaboratory")),
    false,
  );
});

Deno.test(
  "a page that cannot be read keeps that provider's labels and fails the run",
  async () => {
    const { writes, status, body } = await run({
      medichecks: new Response("busy", { status: 429 }),
      goodbody: html("<h1>Just a moment...</h1>"),
      lola: html(LOLA),
    });
    assertEquals(status, 502);
    assertEquals(body.success, false);
    // The health check emails this sentence: names, and no id or status code.
    assertEquals(
      body.error,
      "Not refreshed: Medichecks (Firecrawl, the service that opens the page, refused the request), Goodbody Clinic (best-seller section not found).",
    );
    assertEquals(
      writes.some(
        (w) =>
          /provider_id=eq\.(medichecks|goodbody-clinic)/.test(w.query) ||
          /id=eq\.(m|g)\d/.test(w.query),
      ),
      false,
    );
  },
);

Deno.test(
  "a page that refuses us is told without its status code",
  async () => {
    const { body } = await run({
      medichecks: html(MEDICHECKS),
      goodbody: html(GOODBODY),
      lola: new Response("", { status: 403 }),
    });
    assertEquals(
      body.error,
      "Not refreshed: Lola Health (the provider refused to show us the page).",
    );
  },
);

Deno.test("a provider that marks no best seller loses its labels", async () => {
  const { writes, status } = await run({
    medichecks: html(MEDICHECKS),
    goodbody: html(GOODBODY),
    lola: html(`<a href="/products/vital-check">£145</a>`),
  });
  assertEquals(status, 200);
  assert(
    writes.some(
      (w) =>
        w.body.is_popular === false &&
        w.query.includes("provider_id=eq.lola-health"),
    ),
  );
  assertEquals(
    writes.some((w) => w.query.includes("eq.l1")),
    false,
  );
});

Deno.test("a database fault is told in our words, not its own", async () => {
  const { status, body } = await run(
    {
      medichecks: html(MEDICHECKS),
      goodbody: html(GOODBODY),
      lola: html(LOLA),
    },
    "lola-health",
  );
  assertEquals(status, 502);
  assert(body.error?.includes("its listed tests could not be read"));
  assertEquals(JSON.stringify(body).includes("secret_table"), false);
});

Deno.test(
  "a failed fetch is told in our words, not the runtime's",
  async () => {
    const { status, body } = await run({
      medichecks: html(MEDICHECKS),
      goodbody: html(GOODBODY),
      lola: new Response(
        new ReadableStream({
          start: (stream) =>
            stream.error(new TypeError("connect to 10.0.0.1 refused")),
        }),
      ),
    });
    assertEquals(status, 502);
    assert(body.error?.includes("Lola Health (its page could not be read)"));
    assertEquals(JSON.stringify(body).includes("10.0.0.1"), false);
  },
);

Deno.test("labels that cannot be saved are told in our words too", async () => {
  const { status, body } = await run(
    {
      medichecks: html(MEDICHECKS),
      goodbody: html(GOODBODY),
      lola: html(LOLA),
    },
    "writes",
  );
  assertEquals(status, 502);
  assert(JSON.stringify(body).includes("its labels could not be saved"));
  assertEquals(JSON.stringify(body).includes("secret_table"), false);
});
