// mhc-medichecks-sync — price and catalogue sync for Medichecks, from the tags
// and prices in its store feed.
//
// The feed is longer than one page, and three jobs read a page each
// (?page=1 to 3). Every run refreshes the tests we list, compares the number
// of biomarkers with the provider's, adds tests that are new in the feed and
// brings back tests a job had retired: see ../_shared/scrape/store-sync.ts and
// ../mhc-shopify-rich-sync/AGENTS.md.
//
// The description is always the provider's own text, word for word. It is
// never rewritten.
//
// Auth: ../_shared/mhc-auth.ts accepts only the x-mhc-sync-secret header,
// compared in constant time against Vault mhc_sync_secret. A ?secret= address
// is refused (401). No secret is committed here.
import { createClient } from "npm:@supabase/supabase-js@2";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { checkMhcSyncSecret, syncRefusal } from "../_shared/mhc-auth.ts";
import { STORES } from "../_shared/scrape/store-products.ts";
import { runStoreSync } from "../_shared/scrape/store-sync.ts";
import { SYNC_USER_AGENT } from "../_shared/scrape/user-agent.ts";

const FUNCTION_NAME = "mhc-medichecks-sync";
const PROVIDER = "medichecks";
/**
 * The last page a scheduled job reads, and the database copies: see
 * mhc_shopify_feed_urls(). src/lib/ci/__tests__/price-sync-rules.test.ts
 * holds the three together.
 */
const LAST_PAGE = 3;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(
  withInvocationLog(FUNCTION_NAME, async (req) => {
    const params = new URL(req.url).searchParams;
    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const auth = await checkMhcSyncSecret(req, db, FUNCTION_NAME);
    const refused = syncRefusal(auth);
    if (refused) return refused;
    const page = Number(params.get("page") ?? "1");
    const store = STORES[PROVIDER];
    if (!store || !Number.isSafeInteger(page) || page < 1)
      return json({ ok: false, error: "page must be 1 or more" }, 400);
    const { body, httpStatus } = await runStoreSync({
      db,
      providerId: PROVIDER,
      store,
      functionName: FUNCTION_NAME,
      userAgent: SYNC_USER_AGENT,
      page,
      lastPage: LAST_PAGE,
      // ?dry=1 writes nothing and returns what a run would do.
      dry: params.get("dry") === "1",
    });
    return json(body, httpStatus);
  }),
);
