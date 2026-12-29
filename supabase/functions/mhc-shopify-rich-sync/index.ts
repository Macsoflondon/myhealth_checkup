// mhc-shopify-rich-sync — price and catalogue sync for Goodbody Clinic and
// London Health Company, from each store's own product feed.
//
// Every run refreshes the tests we list, compares their biomarker lists with
// the provider's, adds tests that are new in the feed and brings back tests a
// job had retired. The rules are in ../_shared/scrape/listing-rules.ts and
// store-products.ts; ./AGENTS.md says why they are strict.
//
// The description is always the provider's own text, word for word. It is
// never rewritten.
//
// Auth: ../_shared/mhc-auth.ts accepts only the x-mhc-sync-secret header,
// compared in constant time against Vault mhc_sync_secret. A ?secret= address
// is refused (401). No secret is committed here.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { checkMhcSyncSecret } from "../_shared/mhc-auth.ts";
import { loadBiomarkerNames } from "../_shared/scrape/biomarker-names.ts";
import {
  type ListingFacts,
  newListing,
  notStated,
  refreshedColumns,
} from "../_shared/scrape/listing-row.ts";
import {
  LAB_COLUMNS,
  sameNameKey,
  sharedFacts,
} from "../_shared/scrape/listing-rules.ts";
import {
  addListing,
  bringBackListing,
  keepListingImage,
  type ListingWriter,
  readRetired,
} from "../_shared/scrape/listing-writes.ts";
import { shopifyProductHandle } from "../_shared/scrape/product-url.ts";
import {
  BiomarkerComparison,
  type ComparedTest,
  ReviewItems,
  storedMarkers,
} from "../_shared/scrape/review-items.ts";
import { RunOutcome } from "../_shared/scrape/run-outcome.ts";
import {
  fetchShopifyFeedPage,
  shopifyFeedUrl,
} from "../_shared/scrape/shopify-feed.ts";
import {
  type StoreProduct,
  STORES,
  type StoreRules,
  type StoreTest,
} from "../_shared/scrape/store-products.ts";

const FUNCTION_NAME = "mhc-shopify-rich-sync";
const USER_AGENT = "myhealthcheckup-sync/1.0";
const FEED_PAGES = 6;
const FEED_PAGE_SIZE = 250;
/** More than this in one run is a fault in the feed or the catalogue read. */
const MAX_ADDED = 30;
const MAX_PICTURES = 10;
/** Above this share of listed tests missing, the feed itself is in doubt. */
const MISSING_LIMIT = 0.25;

interface StoredTest {
  id: string;
  test_name: string;
  url: string | null;
  price: number | string | null;
  is_active?: boolean | null;
  biomarker_count: number | null;
  biomarkers_list?: unknown;
  sample_type?: string | null;
  image_url?: string | null;
  source_section?: string | null;
  clinical_review_type?: string | null;
  clinical_review_fee?: number | string | null;
  [column: string]: unknown;
}

const STORED_COLUMNS = [
  "id",
  "test_name",
  "url",
  "price",
  "is_active",
  "biomarker_count",
  "biomarkers_list",
  "sample_type",
  "image_url",
  "source_section",
  "clinical_review_type",
  "clinical_review_fee",
  ...LAB_COLUMNS,
].join(", ");

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json" },
  });

async function readFeed(
  store: StoreRules,
  db: SupabaseClient,
  outcome: RunOutcome,
): Promise<{ products: StoreProduct[]; sources: string[]; whole: boolean }> {
  const products: StoreProduct[] = [];
  const sources: string[] = [];
  for (let page = 1; page <= FEED_PAGES; page++) {
    const url = shopifyFeedUrl(store.domain, page);
    let batch: StoreProduct[];
    try {
      // Falls back to the database's copy when Shopify refuses the edge (429).
      const feed = await fetchShopifyFeedPage(url, db, {
        headers: { "User-Agent": USER_AGENT },
      });
      sources.push(feed.source);
      batch = feed.products.filter(
        (product) =>
          typeof product?.title === "string" &&
          typeof product.handle === "string",
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (page === 1) outcome.noSource(`product feed: ${reason}`);
      else
        outcome.unread({
          url,
          message: `product feed page ${page}: ${reason}`,
        });
      return { products, sources, whole: false };
    }
    products.push(...batch);
    if (batch.length < FEED_PAGE_SIZE) break;
  }
  if (products.length === 0) outcome.noSource("the product feed is empty");
  return { products, sources, whole: products.length > 0 };
}

const factsOf = (test: StoreTest, price: number): ListingFacts => ({
  ...test,
  name: test.title,
  price,
});

const comparedTest = (row: StoredTest, url: string): ComparedTest => ({
  id: row.id,
  test_name: row.test_name,
  url,
  biomarkers_list: row.biomarkers_list,
});

type Match = { product: StoreProduct; method: "url" | "exact" };

/** Pairs stored tests with products: by address, then by the same full name. */
function matchTests(
  rows: readonly StoredTest[],
  products: readonly StoreProduct[],
  store: StoreRules,
): { matches: Map<string, Match>; taken: Set<string> } {
  const matches = new Map<string, Match>();
  const taken = new Set<string>();
  const byHandle = new Map(
    products.map((product) => [product.handle.toLowerCase(), product]),
  );
  for (const row of rows) {
    const handle = shopifyProductHandle(row.url, store.domain);
    const product = handle ? byHandle.get(handle) : undefined;
    if (!handle || !product || taken.has(handle)) continue;
    taken.add(handle);
    matches.set(row.id, { product, method: "url" });
  }
  // A provider that changes an address keeps the name. The name has to be the
  // same in full and belong to one product only.
  const byName = new Map<string, StoreProduct[]>();
  for (const product of products) {
    if (taken.has(product.handle.toLowerCase())) continue;
    const key = sameNameKey(product.title);
    byName.set(key, [...(byName.get(key) ?? []), product]);
  }
  for (const row of rows) {
    if (matches.has(row.id)) continue;
    const named = byName.get(sameNameKey(row.test_name)) ?? [];
    const [product] = named;
    if (!product || named.length > 1) continue;
    const handle = product.handle.toLowerCase();
    if (taken.has(handle)) continue;
    taken.add(handle);
    matches.set(row.id, { product, method: "exact" });
  }
  return { matches, taken };
}

Deno.serve(
  withInvocationLog(FUNCTION_NAME, async (req) => {
    const params = new URL(req.url).searchParams;
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    // Fail closed: an unreadable Vault secret answers 503; a wrong or missing
    // secret header answers 401.
    const auth = await checkMhcSyncSecret(req, supabase, FUNCTION_NAME);
    if (!auth.ok && auth.reason === "not_configured")
      return new Response("sync secret not configured", { status: 503 });
    if (!auth.ok) return new Response("unauthorized", { status: 401 });
    const providerId = params.get("provider") ?? "";
    const store = STORES[providerId];
    if (!store) return json({ ok: false, error: "unknown provider" }, 400);

    // ?dry=1 reads everything, writes nothing and returns what a run would do.
    const dry = params.get("dry") === "1";
    const startedAt = new Date().toISOString();
    const stamp = startedAt;
    const outcome = new RunOutcome();
    const review = new ReviewItems();
    const writer: ListingWriter = {
      db: supabase,
      providerId,
      changedBy: FUNCTION_NAME,
      userAgent: USER_AGENT,
    };

    const { data, error: readError } = await supabase
      .from("provider_tests")
      .select(STORED_COLUMNS)
      .eq("provider_id", providerId)
      .order("created_at")
      .limit(1000);
    if (readError) outcome.noSource("the stored catalogue could not be read");
    const stored = (data ?? []) as unknown as StoredTest[];
    const active = stored.filter((row) => row.is_active !== false);
    const hidden = stored.filter((row) => row.is_active === false);
    const feed = await readFeed(store, supabase, outcome);
    const names = await loadBiomarkerNames(supabase);
    const check = new BiomarkerComparison(review, names);

    const notTests = new Map<string, string>();
    for (const product of feed.products) {
      const reason = store.notATest(product);
      if (reason) notTests.set(product.handle.toLowerCase(), reason);
    }
    const tests = feed.products.filter(
      (product) => !notTests.has(product.handle.toLowerCase()),
    );
    const { matches, taken } = matchTests(active, tests, store);

    const added: Array<{ test_name: string; url: string; price: number }> = [];
    const broughtBack: Array<{ id: string; test_name: string; url: string }> =
      [];
    const notAdded: Array<{ handle: string; title: string; reason: string }> =
      feed.products
        .filter((product) => notTests.has(product.handle.toLowerCase()))
        .map((product) => ({
          handle: product.handle,
          title: product.title,
          reason: notTests.get(product.handle.toLowerCase()) ?? "",
        }));
    const decisions: Array<Record<string, unknown>> = [];
    let written = 0;
    let filled = 0;
    let markedNotStated = 0;
    let pictures = 0;

    // 1. Tests we list. A row that is not in the feed is left as it is: its
    //    check date ages and the 72-hour rule hides it.
    for (const row of readError ? [] : active) {
      const match = matches.get(row.id);
      const test = match
        ? store.read(match.product, names, row.biomarker_count)
        : null;
      decisions.push({
        db_id: row.id,
        db_name: row.test_name,
        method: match?.method ?? "",
        confident: test !== null && test.price !== null,
        feed_title: test?.title ?? null,
        url: test?.url ?? null,
        base_price: test?.price ?? null,
        turnaround_text: test?.turnaround ?? null,
      });
      if (!match || !test) {
        if (!feed.whole) continue;
        const handle = shopifyProductHandle(row.url, store.domain) ?? "";
        const sold = notTests.get(handle);
        const message = sold
          ? `The provider now sells this as ${sold}. The listing is hidden after 72 hours.`
          : "Not in the provider's product feed. The listing is hidden after 72 hours.";
        review.add({
          kind: "listing",
          message,
          ...(row.url ? { url: row.url } : {}),
          test_id: row.id,
          test_name: row.test_name,
        });
        check.notCompared(row, "the provider's feed no longer has this test");
        continue;
      }
      if (test.price === null) {
        outcome.unread({
          url: test.url,
          test: row.test_name,
          message: "no price in the feed",
        });
        check.notCompared(row, "the feed has no price for this test");
        continue;
      }
      outcome.read();
      const columns = refreshedColumns(factsOf(test, test.price), row, stamp);
      const compared = check.compare(comparedTest(row, test.url), test.markers);
      if (compared.outcome === "fill") {
        columns["biomarkers_list"] = compared.list;
        columns["biomarkers_not_stated"] = false;
        // The advertised count is never changed, only filled.
        if (row.biomarker_count === null)
          columns["biomarker_count"] =
            test.markers.count ?? compared.list.length;
        filled++;
      } else if (storedMarkers(row.biomarkers_list).length === 0) {
        columns["biomarkers_not_stated"] = true;
        markedNotStated++;
      }
      if (dry) continue;
      const { error } = await supabase
        .from("provider_tests")
        .update(columns)
        .eq("id", row.id);
      if (error) {
        outcome.problem({
          test: row.test_name,
          url: test.url,
          message: `not written: ${error.message}`,
        });
        continue;
      }
      written++;
      // A picture is copied when none is stored, or when an earlier copy
      // failed and the listing still points at the provider's own address.
      if (
        test.imageUrl &&
        pictures < MAX_PICTURES &&
        (!row.image_url || row.image_url === test.imageUrl)
      ) {
        pictures++;
        const problem = await keepListingImage(writer, row.id, test.imageUrl);
        if (problem) outcome.problem({ test: row.test_name, message: problem });
      }
    }
    const missing = active.length - matches.size;
    if (feed.whole && missing > active.length * MISSING_LIMIT)
      outcome.problem({
        message: `${missing} of ${active.length} listed tests are not in the provider's feed`,
      });

    // 2. Tests on sale that we do not list. Nothing is added when either side
    //    was not read whole, or when a person's decision cannot be checked.
    const unlisted = tests.filter(
      (product) => !taken.has(product.handle.toLowerCase()),
    );
    const canAdd = !readError && feed.whole && stored.length > 0;
    if (!readError && stored.length === 0)
      outcome.problem({
        message: "the stored catalogue is empty, so nothing was added",
      });
    const retired = canAdd
      ? await readRetired(
          supabase,
          providerId,
          hidden.map((row) => row.id),
        )
      : new Set<string>();
    if (retired === null)
      outcome.problem({
        message:
          "the change log could not be read, so no test was added or brought back",
      });
    const labFacts = sharedFacts(active, LAB_COLUMNS);
    for (const product of canAdd && retired ? unlisted : []) {
      const handle = product.handle.toLowerCase();
      const before = hidden.filter(
        (row) =>
          shopifyProductHandle(row.url, store.domain) === handle ||
          (shopifyProductHandle(row.url, store.domain) !== null &&
            sameNameKey(row.test_name) === sameNameKey(product.title)),
      );
      const byHand = before.find((row) => !retired?.has(row.id));
      const test = store.read(
        product,
        names,
        before[0]?.biomarker_count ?? null,
      );
      const skip = (reason: string) =>
        notAdded.push({ handle: product.handle, title: test.title, reason });
      if (byHand) {
        skip("switched off here by a person");
        review.add({
          kind: "listing",
          message:
            "On sale at the provider, but switched off here by a person. It stays off.",
          url: test.url,
          test_id: byHand.id,
          test_name: byHand.test_name,
        });
        continue;
      }
      if (test.price === null) {
        skip("no price in the feed");
        continue;
      }
      if (added.length + broughtBack.length >= MAX_ADDED) {
        skip("over the limit for one run, left for the next");
        continue;
      }
      const facts = factsOf(test, test.price);
      const [row] = before;
      if (row) {
        const columns = refreshedColumns(facts, row, stamp);
        const compared = check.compare(
          comparedTest(row, test.url),
          test.markers,
        );
        if (compared.outcome === "fill") {
          columns["biomarkers_list"] = compared.list;
          columns["biomarkers_not_stated"] = false;
          columns["measurement_type"] = test.measures;
          columns["biomarker_count"] =
            test.markers.count ?? compared.list.length;
          filled++;
        }
        const result = dry
          ? null
          : await bringBackListing(
              writer,
              { ...row, price: row.price, url: row.url },
              { ...columns, data_status: "partial" },
            );
        if (result && !result.back) {
          skip(`not brought back: ${result.reason}`);
          if (result.reason === "failed")
            outcome.problem({
              test: row.test_name,
              url: test.url,
              message: "could not be brought back",
            });
          continue;
        }
        for (const problem of result?.problems ?? [])
          outcome.problem({ test: row.test_name, message: problem });
        broughtBack.push({
          id: row.id,
          test_name: row.test_name,
          url: test.url,
        });
        continue;
      }
      const result = dry
        ? null
        : await addListing(
            writer,
            newListing(providerId, facts, labFacts, stamp),
          );
      if (result && !result.added) {
        const reason =
          result.reason === "exists"
            ? "a listing with this name or address already exists"
            : result.reason === "excluded"
              ? "on the owner's exclusion list"
              : "the database refused it";
        skip(reason);
        if (result.reason === "failed")
          outcome.problem({
            test: test.title,
            url: test.url,
            message: `not added: ${reason}`,
          });
        else
          review.add({
            kind: "listing",
            message: `Not added: ${reason}.`,
            url: test.url,
            test_name: test.title,
          });
        continue;
      }
      added.push({ test_name: test.title, url: test.url, price: test.price });
      if (!result) continue;
      for (const problem of result.problems)
        outcome.problem({ test: test.title, message: problem });
      const gaps = notStated(facts);
      if (gaps.length > 0)
        review.add({
          kind: "listing",
          message: `Added. The provider's page does not state: ${gaps.join(", ")}.`,
          url: test.url,
          test_id: result.id,
          test_name: test.title,
        });
      if (!result.category)
        review.add({
          kind: "category",
          message:
            "Added without a category, because no rule matches the provider's section.",
          url: test.url,
          test_id: result.id,
          test_name: test.title,
        });
    }

    const metadata = {
      feed_products: feed.products.length,
      feed_sources: feed.sources,
      matched: matches.size,
      missing,
      added,
      brought_back: broughtBack,
      not_added: notAdded.slice(0, 50),
      biomarker_lists_filled: filled,
      biomarkers_not_stated_set: markedNotStated,
      ...outcome.metadata(),
      ...check.metadata(),
      ...review.metadata(),
    };
    if (!dry) {
      // Logging must never block the answer.
      const { error } = await supabase.from("scrape_runs").insert({
        provider_id: providerId,
        scraper_function: FUNCTION_NAME,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status: outcome.status,
        tests_seen: matches.size + added.length + broughtBack.length,
        tests_new: added.length,
        tests_updated: written + broughtBack.length,
        tests_deactivated: 0,
        tests_unchanged: Math.max(0, matches.size - written),
        errors: outcome.errors,
        metadata,
      });
      if (error) console.error(`[${FUNCTION_NAME}] run log write failed`);
    }
    return json({
      ok: outcome.status !== "error",
      provider: providerId,
      dry,
      status: outcome.status,
      errors: outcome.errors,
      db_active: active.length,
      written,
      ...metadata,
      decisions,
    });
  }),
);
