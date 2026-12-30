// The 14 kept old price functions are off: each answers 409 to every caller
// before it reads a header, a body, the database or a provider. Needs no
// network once the imports are cached.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { LEGACY_SWITCH, legacyGate } from "./legacy-gate.ts";
import { captureHandler } from "./testing/capture-handler.ts";

const KEPT = [
  "lola-health-scraper",
  "goodbody-scraper",
  "randox-scraper",
  "clinilabs-scraper",
  "london-health-scraper",
  "medical-diagnosis-scraper",
  "scrape-london-lab",
  "medichecks-firecrawl",
  "apify-scrape-provider",
  "apify-ingest",
  "run-all-scrapers",
  "purge-and-rescrape",
  "sync-apify-data",
  "trigger-all-scrapers",
];
const KEY = "test-service-key";

for (const name of KEPT)
  Deno.test(`${name} is switched off`, async () => {
    Deno.env.delete(LEGACY_SWITCH);
    Deno.env.set("SUPABASE_URL", "https://database.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", KEY);
    const handler = await captureHandler(
      () => import(new URL(`../${name}/index.ts`, import.meta.url).href),
    );
    const original = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = () => {
      requests++;
      return Promise.resolve(Response.json({}));
    };
    try {
      for (const switchedTo of [null, "", "off", "ON", "true"]) {
        if (switchedTo === null) Deno.env.delete(LEGACY_SWITCH);
        else Deno.env.set(LEGACY_SWITCH, switchedTo);
        for (const method of ["POST", "GET", "OPTIONS"]) {
          const request = new Request(`https://test.local/${name}`, {
            method,
            headers: { authorization: `Bearer ${KEY}` },
            body:
              method === "POST"
                ? JSON.stringify({ providerId: "randox", confirm: true })
                : undefined,
          });
          const response = await handler(request);
          assertEquals(response.status, 409);
          assertEquals(typeof (await response.json()).error, "string");
          assertEquals(request.bodyUsed, false);
        }
      }
      assertEquals(requests, 0);
      // Switched on, the function's own checks answer again.
      Deno.env.set(LEGACY_SWITCH, "on");
      const refused = await handler(
        new Request(`https://test.local/${name}`, { method: "OPTIONS" }),
      );
      assertEquals(refused.status, 200);
      await refused.body?.cancel();
    } finally {
      globalThis.fetch = original;
      Deno.env.delete(LEGACY_SWITCH);
    }
  });

Deno.test("only the exact value opens the gate", () => {
  Deno.env.set(LEGACY_SWITCH, "on");
  assertEquals(legacyGate(), null);
  Deno.env.delete(LEGACY_SWITCH);
  assertEquals(legacyGate()?.status, 409);
});
