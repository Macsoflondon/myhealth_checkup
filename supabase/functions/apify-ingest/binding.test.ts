import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const webhook = await captureHandler(() => import("./index.ts"));
const recovery = await captureHandler(
  () => import("../sync-apify-data/index.ts"),
);
const stored = {
  provider_id: "clinilabs",
  scraper_function: "apify-scrape-provider",
  metadata: { apify_dataset_id: "dataset1", apify_run_id: "run1" },
};

for (const [name, handler] of [
  ["webhook", webhook],
  ["manual recovery", recovery],
] as const) {
  Deno.test(
    `${name} refuses unbound datasets before credentialed reads or writes`,
    async () => {
      const oldFetch = globalThis.fetch;
      const names = [
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "APIFY_API_TOKEN",
        "LEGACY_SCRAPERS",
      ];
      const previous = names.map((key) => Deno.env.get(key));
      Deno.env.set("SUPABASE_URL", "https://database.test");
      Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-key");
      Deno.env.set("APIFY_API_TOKEN", "test-token");
      // Kept functions are off by default (_shared/legacy-gate.ts).
      Deno.env.set("LEGACY_SCRAPERS", "on");
      let datasetReads = 0;
      let writes = 0;
      let bound = false;
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        if (url.hostname === "api.apify.com") {
          datasetReads++;
          return Response.json([]);
        }
        if (url.pathname.includes("/rpc/apify_ingest_secret"))
          return Response.json("test-secret");
        const method =
          init?.method ?? (input instanceof Request ? input.method : "GET");
        if (method !== "GET" && method !== "HEAD") {
          writes++;
          return new Response(null, { status: 201 });
        }
        if (url.pathname.endsWith("/provider_tests"))
          return new Response(null, {
            status: 200,
            headers: { "content-range": "0-0/1" },
          });
        return Response.json(
          name === "webhook" ? (bound ? stored : null) : bound ? [stored] : [],
        );
      };
      const req = () =>
        new Request("https://test.local/import", {
          method: "POST",
          headers: {
            authorization: "Bearer test-key",
            "x-apify-ingest-secret": "test-secret",
          },
          body: JSON.stringify({
            providerId: "clinilabs",
            datasetId: "dataset1",
            runId: "run1",
            scrapeRunId: "11111111-1111-4111-8111-111111111111",
            eventType: "ACTOR.RUN.SUCCEEDED",
          }),
        });
      try {
        assertEquals((await handler(req())).status, 403);
        assertEquals(datasetReads, 0);
        assertEquals(writes, 0);
        bound = true;
        assertEquals((await handler(req())).status, 200);
        assertEquals(datasetReads, 1);
      } finally {
        globalThis.fetch = oldFetch;
        names.forEach((key, index) => {
          const value = previous[index];
          if (value === undefined) Deno.env.delete(key);
          else Deno.env.set(key, value);
        });
      }
    },
  );
}
