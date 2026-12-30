// mhc-shopify-rich-sync — price and catalogue sync for Goodbody Clinic and
// London Health Company, whose feeds carry the whole product page.
//
// Every run refreshes the tests we list, compares their biomarker lists with
// the provider's, adds tests that are new in the feed and brings back tests a
// job had retired: see ../_shared/scrape/store-sync.ts and ./AGENTS.md.
//
// The description is always the provider's own text, word for word. It is
// never rewritten.
//
// Auth: ../_shared/mhc-auth.ts accepts only the x-mhc-sync-secret header,
// compared in constant time against Vault mhc_sync_secret. A ?secret= address
// is refused (401). No secret is committed here.
import { createClient } from "npm:@supabase/supabase-js@2";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { checkMhcSyncSecret } from "../_shared/mhc-auth.ts";
import { STORES } from "../_shared/scrape/store-products.ts";
import { runStoreSync } from "../_shared/scrape/store-sync.ts";

const FUNCTION_NAME = "mhc-shopify-rich-sync";
const PROVIDERS = new Set(["goodbody-clinic", "london-health-company"]);

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json" },
  });

Deno.serve(
  withInvocationLog(FUNCTION_NAME, async (req) => {
    const params = new URL(req.url).searchParams;
    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    // Fail closed: an unreadable Vault secret answers 503; a wrong or missing
    // secret header answers 401.
    const auth = await checkMhcSyncSecret(req, db, FUNCTION_NAME);
    if (!auth.ok && auth.reason === "not_configured")
      return new Response("sync secret not configured", { status: 503 });
    if (!auth.ok) return new Response("unauthorized", { status: 401 });
    const providerId = params.get("provider") ?? "";
    const store = PROVIDERS.has(providerId) ? STORES[providerId] : undefined;
    if (!store) return json({ ok: false, error: "unknown provider" }, 400);
    const { body, httpStatus } = await runStoreSync({
      db,
      providerId,
      store,
      functionName: FUNCTION_NAME,
      userAgent: "myhealthcheckup-sync/1.0",
      page: null,
      // ?dry=1 writes nothing and returns what a run would do.
      dry: params.get("dry") === "1",
    });
    return json(body, httpStatus);
  }),
);
