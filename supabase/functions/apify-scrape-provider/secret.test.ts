// deno test supabase/functions/apify-scrape-provider/secret.test.ts
import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  apifyWebhookHeadersTemplate,
  readApifyIngestSecret,
} from "../_shared/apify-ingest-secret.ts";
import type { MhcRpcClient } from "../_shared/mhc-auth.ts";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const db = (
  data: unknown,
  error: { message: string } | null = null,
): MhcRpcClient => ({
  rpc: (fn: string) => {
    assertEquals(fn, "apify_ingest_secret");
    return Promise.resolve({ data, error });
  },
});

Deno.test(
  "reads the dedicated secret through rpc('apify_ingest_secret')",
  async () => {
    assertEquals(await readApifyIngestSecret(db("vault-value")), "vault-value");
  },
);

Deno.test(
  "returns null (caller answers 503, no run) when Vault has nothing",
  async () => {
    assertEquals(await readApifyIngestSecret(db(null)), null);
    assertEquals(await readApifyIngestSecret(db("  ")), null);
    assertEquals(
      await readApifyIngestSecret(db(null, { message: "denied" })),
      null,
    );
  },
);

Deno.test("headersTemplate carries only x-apify-ingest-secret", () => {
  assertEquals(JSON.parse(apifyWebhookHeadersTemplate("v")), {
    "x-apify-ingest-secret": "v",
  });
});

Deno.test(
  "the function source never sends the service role key or SCRAPER_CRON_SECRET to Apify",
  async () => {
    const src = await Deno.readTextFile(new URL("./index.ts", import.meta.url));
    assertEquals(/SCRAPER_CRON_SECRET"\) \?\? serviceKey/.test(src), false);
    assertEquals(
      /x-apify-ingest-secret["']?\s*:\s*serviceKey/.test(src),
      false,
    );
    assertEquals(src.includes("secret: ingestSecret"), true);
  },
);

const SECRET = "vault-webhook-secret";
const SERVICE = "test-service-key";
const RUN_ROW = "11111111-1111-4111-8111-111111111111";

const handler = await captureHandler(() => import("./index.ts"));

interface Sent {
  method: string;
  url: string;
  body: string;
}

/** Runs the function with the gate open against a fake database and Apify. */
async function dispatch(webhookStatus: number) {
  const env: Record<string, string> = {
    LEGACY_SCRAPERS: "on",
    SUPABASE_URL: "https://database.test",
    SUPABASE_SERVICE_ROLE_KEY: SERVICE,
    APIFY_API_TOKEN: "test-token",
  };
  for (const [name, value] of Object.entries(env)) Deno.env.set(name, value);
  const original = globalThis.fetch;
  const sent: Sent[] = [];
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname, hostname } = new URL(request.url);
    sent.push({
      method: request.method,
      url: request.url,
      body: await request.text(),
    });
    if (hostname === "api.apify.com") {
      if (pathname === "/v2/webhooks")
        return Response.json({}, { status: webhookStatus });
      return Response.json(
        { data: { id: "run1", defaultDatasetId: "dataset1" } },
        { status: 201 },
      );
    }
    if (pathname.endsWith("/rpc/apify_ingest_secret"))
      return Response.json(SECRET);
    if (pathname.endsWith("/apify_provider_configs"))
      return Response.json({
        provider_id: "clinilabs",
        start_urls: [{ url: "https://example.test/" }],
        page_function: "x",
        enabled: true,
      });
    if (pathname.endsWith("/scrape_runs") && request.method === "POST")
      return Response.json({ id: RUN_ROW }, { status: 201 });
    return new Response(null, { status: 204 });
  };
  try {
    const response = await handler(
      new Request("https://test.local/apify-scrape-provider", {
        method: "POST",
        headers: { authorization: `Bearer ${SERVICE}` },
        body: JSON.stringify({ provider_id: "clinilabs" }),
      }),
    );
    return { status: response.status, body: await response.json(), sent };
  } finally {
    globalThis.fetch = original;
    for (const name of Object.keys(env)) Deno.env.delete(name);
  }
}

const holds = (text: string): boolean => {
  const decoded = [...decodeURIComponent(text).matchAll(/[\w+/=]{16,}/g)].map(
    ([value]) => {
      try {
        return atob(value);
      } catch {
        return "";
      }
    },
  );
  return [text, ...decoded].some((value) => value.includes(SECRET));
};

/** The run log's own address in the project. */
const isRunRow = (url: string): boolean =>
  new URL(url).pathname === "/rest/v1/scrape_runs";

Deno.test("the webhook secret is never in an address", async () => {
  const { status, body, sent } = await dispatch(201);
  assertEquals([status, body.run_id], [200, "run1"]);
  assertEquals(
    sent.filter(({ url }) => holds(url)),
    [],
  );
  const apify = sent.filter(
    ({ url }) => new URL(url).hostname === "api.apify.com",
  );
  assertEquals(
    apify.map(({ url }) => url),
    [
      "https://api.apify.com/v2/acts/apify~cheerio-scraper/runs",
      "https://api.apify.com/v2/webhooks",
    ],
  );
  const webhook = JSON.parse(apify[1]?.body ?? "{}");
  assertEquals(webhook.condition, { actorRunId: "run1" });
  assertEquals(webhook.isAdHoc, true);
  assertEquals(
    webhook.requestUrl,
    "https://database.test/functions/v1/apify-ingest",
  );
  assertEquals(JSON.parse(webhook.headersTemplate), {
    "x-apify-ingest-secret": SECRET,
  });
  assertEquals(JSON.parse(webhook.payloadTemplate).scrapeRunId, RUN_ROW);
  // The run is on record before Apify can call back about it.
  const recorded = sent.findIndex(
    ({ url, method }) => isRunRow(url) && method === "PATCH",
  );
  const asked = sent.findIndex(
    ({ url }) => new URL(url).pathname === "/v2/webhooks",
  );
  // -1 would mean that it was never recorded.
  assertEquals([recorded >= 0, recorded < asked], [true, true]);
  // apify-ingest matches the call to the run by these two.
  const { metadata } = JSON.parse(sent[recorded]!.body);
  assertEquals(
    [metadata.apify_run_id, metadata.apify_dataset_id],
    ["run1", "dataset1"],
  );
});

Deno.test("a run nobody would hear about is stopped and logged", async () => {
  const { status, body, sent } = await dispatch(400);
  assertEquals(status, 502);
  assertEquals(
    body.error,
    "Apify webhook registration failed [400]. Run run1 was stopped.",
  );
  assertEquals(
    sent.some(
      ({ url }) => new URL(url).pathname === "/v2/actor-runs/run1/abort",
    ),
    true,
  );
  assertEquals(
    sent.some(({ url, body }) => isRunRow(url) && /"error"/.test(body)),
    true,
  );
});
