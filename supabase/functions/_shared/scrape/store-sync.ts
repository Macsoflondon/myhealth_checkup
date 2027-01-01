// One run of a provider's Shopify store feed: Goodbody Clinic, London Health
// Company, Clinilabs and Medichecks. All four follow the same rules, so a test
// is refreshed, compared, added and brought back in one way.
//
// The rules are in listing-rules.ts and store-products.ts, and explained in
// ../../mhc-shopify-rich-sync/AGENTS.md.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { loadBiomarkerNames } from "./biomarker-names.ts";
import {
  DESCRIPTION_REMOVED,
  descriptionColumns,
  descriptionFromHtml,
} from "./description.ts";
import {
  type ListingFacts,
  newListing,
  notStated,
  REFRESHED_COLUMNS,
  refreshedColumns,
} from "./listing-row.ts";
import { productPicture, sharedPictures } from "./listing-image.ts";
import {
  NEW_PRICE_IN_DOUBT,
  newPriceInDoubt,
  priceRefused,
  pricesInDoubt,
  type Rename,
  sameNameKey,
} from "./listing-rules.ts";
import {
  addListing,
  bringBackListing,
  CATALOGUE_CUT,
  CATALOGUE_LIMIT,
  followRename,
  keepListingImage,
  type ListingWriter,
  readRetired,
} from "./listing-writes.ts";
import { shopifyProductHandle } from "./product-url.ts";
import {
  BiomarkerComparison,
  type ComparedTest,
  ReviewItems,
  storedMarkers,
} from "./review-items.ts";
import { pageReader } from "./page-fetch.ts";
import { Removals } from "./removals.ts";
import { robotsGate } from "./robots.ts";
import {
  HIDDEN_LATER,
  NO_PRICE,
  ROBOTS_REFUSED,
  runAnswer,
  RunOutcome,
  type RunStatus,
  unreadReason,
} from "./run-outcome.ts";
import {
  fetchShopifyFeedPage,
  ShopifyFeedUnavailable,
  shopifyFeedUrl,
} from "./shopify-feed.ts";
import type { StoreProduct, StoreRules, StoreTest } from "./store-products.ts";
import {
  changedColumns,
  refusedWrite,
  stampChecked,
} from "./stored-changes.ts";

export const EMPTY_FEED_MESSAGE = "Shopify product feed empty";
const FEED_PAGES = 6;
const FEED_PAGE_SIZE = 250;
/** More than this in one run is a fault in the feed or the catalogue read. */
const MAX_ADDED = 30;
const MAX_PICTURES = 10;
/** Products named in the run log as not added. */
const MAX_NAMED = 50;
/** Above this share of listed tests missing, the feed itself is in doubt. */
const MISSING_LIMIT = 0.25;
/** A larger price move is written, and listed for a person to look at. */
const LARGE_PRICE_MOVE = 0.4;
/** How long a page's last good run is what the next one is measured by. */
const GOOD_RUN_DAYS = 7;
/** Product pages read for their result time in one run. */
const MAX_TIME_PAGES = 10;
/**
 * Product pages read for a doctor's review in one run. Medichecks has 177 listed
 * tests on one page of its feed, so four runs a day read each of them within two
 * days. At one page each 1.5 seconds that is 36 seconds (Lola Health's 95 pages
 * take 142).
 */
const MAX_REVIEW_PAGES = 24;
/** No page is asked for a second time within a day. */
const TIME_PAGE_GAP_MS = 86_400_000;
/** The shared gap between two page requests (lola-page-sync.ts). */
const PAGE_GAP_MS = 1500;
const TIME_PAGES_BUDGET_MS = 60_000;
/** This many tests moving to another page of the feed is ordinary. */
const FEW_TESTS = 3;

export interface StoreRun {
  db: SupabaseClient;
  providerId: string;
  store: StoreRules;
  /** The edge function that runs, for the run log and the change log. */
  functionName: string;
  userAgent: string;
  /** One page of a feed that is read in several jobs, or null for all of it. */
  page: number | null;
  /** The last page any job reads, when the feed is read in several jobs. */
  lastPage?: number;
  /** Reads everything, writes nothing and returns what a run would do. */
  dry: boolean;
  /** The gap between two page requests, for tests. */
  pageGapMs?: number;
}

interface StoredTest {
  id: string;
  test_name: string;
  url: string | null;
  price: number | string | null;
  total_expected_cost?: number | string | null;
  is_active?: boolean | null;
  biomarker_count: number | null;
  biomarkers_list?: unknown;
  measurement_type?: string | null;
  sample_type?: string | null;
  image_url?: string | null;
  source_section?: string | null;
  [column: string]: unknown;
}

const STORED_COLUMNS = [
  "id",
  "test_name",
  "total_expected_cost",
  "is_active",
  "biomarker_count",
  "biomarker_count_qualifier",
  "food_count",
  "biomarkers_list",
  "measurement_type",
  "image_url",
  "source_section",
  // Only Medichecks' tags state these two.
  "phlebotomy_included",
  "collection_fee",
  ...REFRESHED_COLUMNS,
].join(", ");

interface Feed {
  products: StoreProduct[];
  sources: string[];
  /** Every page this run asked for was read. */
  complete: boolean;
}

async function readFeed(run: StoreRun, outcome: RunOutcome): Promise<Feed> {
  const products: StoreProduct[] = [];
  const sources: string[] = [];
  const first = run.page ?? 1;
  const last = run.page ?? FEED_PAGES;
  const allowed = robotsGate(run.userAgent);
  for (let page = first; page <= last; page++) {
    const url = shopifyFeedUrl(run.store.domain, page);
    if (!(await allowed(url))) {
      const message = `product feed: ${unreadReason(ROBOTS_REFUSED)}`;
      if (page === first) outcome.noSource(message);
      else outcome.unread({ url, message });
      return { products, sources, complete: false };
    }
    let batch: StoreProduct[];
    let sent = 0;
    try {
      // Falls back to the database's copy when Shopify refuses the edge (429).
      const feed = await fetchShopifyFeedPage(url, run.db, {
        headers: { "User-Agent": run.userAgent },
      });
      sources.push(feed.source);
      sent = feed.products.length;
      batch = feed.products.filter(
        (product) =>
          typeof product?.title === "string" &&
          typeof product.handle === "string",
      );
    } catch (error) {
      // Our own words about both sources, or a plain sentence.
      const known = error instanceof ShopifyFeedUnavailable;
      const reason = known ? error.reason : "it could not be read";
      if (!known) console.error(`[${run.functionName}] ${url}:`, error);
      if (page === first) outcome.noSource(`product feed: ${reason}`);
      else
        outcome.unread({
          url,
          message: `product feed page ${page}: ${reason}`,
        });
      return { products, sources, complete: false };
    }
    products.push(...batch);
    // What the shop sent, before the filter above: a full page has a next one.
    if (sent < FEED_PAGE_SIZE) break;
    // Nothing reads past the last page, so a test there would go unchecked and
    // be hidden after 72 hours. The run is "partial", which stops that.
    if (page >= (run.lastPage ?? FEED_PAGES))
      outcome.problem({
        message: `page ${page} of the product feed is full, so there may be a further page that no job reads`,
      });
  }
  if (products.length > 0) return { products, sources, complete: true };
  // An empty later page means the feed shrank below what the jobs expect.
  if (first === 1) outcome.noSource(EMPTY_FEED_MESSAGE);
  else
    outcome.problem({ message: `page ${first} of the product feed is empty` });
  return { products, sources, complete: false };
}

/**
 * A job that reads one page of the feed cannot count the listed tests that are
 * missing, because they may be on another page. So a page is measured by its
 * own last good run, and the run is "partial" when
 *  - it lost over a quarter of a full page: it was cut short. Not a quarter of
 *    its own size, because the last page is short and a few removed products
 *    are a large part of it;
 *  - it held listed tests and now matches none: the shop has changed its
 *    addresses, or sent something else. A page that never held a test, such as
 *    Medichecks' page of clinic visits, is read and has nothing for us.
 * After a week without a good run the page counts as the shop's new normal.
 */
async function pageInDoubt(
  run: StoreRun,
  products: number,
  matched: number,
): Promise<string | null> {
  if (run.page === null) return null;
  const since = new Date(Date.now() - GOOD_RUN_DAYS * 86_400_000);
  const { data } = await run.db
    .from("scrape_runs")
    .select("tests_seen, metadata")
    .eq("provider_id", run.providerId)
    .eq("scraper_function", run.functionName)
    .eq("status", "success")
    .eq("metadata->>page", String(run.page))
    .gte("started_at", since.toISOString())
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { metadata, tests_seen } = (data ?? {}) as {
    metadata?: Record<string, unknown>;
    tests_seen?: number;
  };
  const before = Number(metadata?.["feed_products"]);
  if (before - products > FEED_PAGE_SIZE * MISSING_LIMIT)
    return `page ${run.page} of the product feed has ${products} products, its last good run had ${before}`;
  return matched === 0 && Number(tests_seen) > FEW_TESTS
    ? `page ${run.page} of the product feed holds none of our tests, its last good run found ${tests_seen}`
    : null;
}

interface PageTimes {
  /** What each page that was read states, by product. */
  times: Map<string, string | null>;
  /** For the run log. `asked` is how the next run knows what it may read. */
  log: {
    asked: string[];
    pages_read: number;
    times_found: number;
    pages_refused: number;
    problem?: string;
  };
}

/** The canonical address of a page, where it names one. */
const canonicalOf = (html: string): string | null =>
  /<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["']/i.exec(
    html,
  )?.[1] ?? null;

/** scrape_runs.metadata.review_pages: how one run's page reading went. */
interface ReviewPagesLog {
  /** How the next run knows what it may read. */
  asked: string[];
  pages_read: number;
  /** Pages that say a doctor reviews the results, or that none does. */
  reviews_found: number;
  included: number;
  not_included: number;
  /** Pages that were read and say neither. */
  not_stated: number;
  /** Not answered, another product's page, or in a shape we do not know. */
  pages_unread: number;
  problem?: string;
}

interface PageReviews {
  /** What each page that was read says, by product. */
  reviews: Map<string, boolean | null>;
  log: ReviewPagesLog;
}

/** When each product's page was last asked for, from the run log. */
async function lastAsked(
  run: StoreRun,
  key: "result_time_pages" | "review_pages",
  now: number,
): Promise<Map<string, number> | null> {
  const { data, error } = await run.db
    .from("scrape_runs")
    .select("started_at, metadata")
    .eq("provider_id", run.providerId)
    .eq("scraper_function", run.functionName)
    .gte("started_at", new Date(now - 4 * TIME_PAGE_GAP_MS).toISOString())
    .order("started_at", { ascending: false })
    .limit(100);
  if (error) return null;
  const askedAt = new Map<string, number>();
  for (const row of (data ?? []) as Array<{
    started_at: string;
    metadata: Record<string, { asked?: unknown } | undefined> | null;
  }>) {
    const asked = row.metadata?.[key]?.asked;
    for (const handle of Array.isArray(asked) ? asked : [])
      if (typeof handle === "string")
        askedAt.set(
          handle,
          Math.max(askedAt.get(handle) ?? 0, Date.parse(row.started_at)),
        );
  }
  return askedAt;
}

/** The products due for a page read: none within a day, longest unread first. */
function dueForReading<P extends { handle: string }>(
  products: readonly P[],
  askedAt: ReadonlyMap<string, number>,
  now: number,
  most: number,
): P[] {
  const last = ({ handle }: P) => askedAt.get(handle) ?? 0;
  return products
    .filter((product) => now - last(product) >= TIME_PAGE_GAP_MS)
    .sort((a, b) => last(a) - last(b))
    .slice(0, most);
}

/**
 * Asks for each page in turn, spaced and robots.txt respected like every page
 * sync, until the time is up. `seen` gets the page, or null when it did not
 * answer or belongs to another product: that says nothing about this one.
 */
async function eachPage(
  run: StoreRun,
  due: ReadonlyArray<{ handle: string; url: string }>,
  asked: string[],
  seen: (handle: string, html: string | null) => void,
): Promise<void> {
  const fetchPage = pageReader(run.userAgent);
  const from = Date.now();
  let started = 0;
  for (const { handle, url } of due) {
    const wait = PAGE_GAP_MS - (Date.now() - started);
    if (started > 0 && wait > 0)
      await new Promise((resolve) =>
        setTimeout(resolve, run.pageGapMs === undefined ? wait : run.pageGapMs),
      );
    if (Date.now() - from >= TIME_PAGES_BUDGET_MS) break;
    started = Date.now();
    asked.push(handle);
    const page = await fetchPage(url);
    const { domain } = run.store;
    const own =
      page.status === 200 &&
      shopifyProductHandle(page.finalUrl, domain) === handle &&
      [handle, null].includes(
        shopifyProductHandle(canonicalOf(page.text), domain),
      );
    seen(handle, own ? page.text : null);
  }
}

/**
 * Reads what the product pages say about a doctor's review, for a shop whose
 * feed leaves it out. The pages to ask for are logged before the first request,
 * so a run that is cut off does not leave the next one asking for them again.
 */
async function readPageReviews(
  run: StoreRun,
  products: ReadonlyArray<{ handle: string; url: string }>,
  runId: string | null,
): Promise<PageReviews | null> {
  const { pageReview } = run.store;
  if (!pageReview || run.dry || products.length === 0) return null;
  const reviews = new Map<string, boolean | null>();
  const log: ReviewPagesLog = {
    asked: [],
    pages_read: 0,
    reviews_found: 0,
    included: 0,
    not_included: 0,
    not_stated: 0,
    pages_unread: 0,
  };
  const now = Date.now();
  const askedAt = await lastAsked(run, "review_pages", now);
  if (!askedAt) {
    log.problem =
      "the run log could not be read, so no page was asked for a doctor's review";
    return { reviews, log };
  }
  const due = dueForReading(products, askedAt, now, MAX_REVIEW_PAGES);
  if (runId && due.length > 0) {
    const { error } = await run.db
      .from("scrape_runs")
      .update({
        metadata: { review_pages: { asked: due.map(({ handle }) => handle) } },
      })
      .eq("id", runId);
    if (error) console.error(`[${run.functionName}] run log write failed`);
  }
  await eachPage(run, due, log.asked, (handle, html) => {
    const said = html === null ? undefined : pageReview(html);
    if (said === undefined) {
      log.pages_unread++;
      return;
    }
    log.pages_read++;
    if (said === null) log.not_stated++;
    else {
      log.reviews_found++;
      if (said) log.included++;
      else log.not_included++;
    }
    reviews.set(handle, said);
  });
  // Nine of ten pages checked on 31/12/2026 state one.
  const { asked, reviews_found } = log;
  if (asked.length > FEW_TESTS && reviews_found < asked.length / 2)
    log.problem = `${reviews_found} of ${asked.length} pages asked for say whether a doctor reviews the results: their words or their format may not be the ones we read`;
  return { reviews, log };
}

/**
 * Reads the result time off the product pages of a shop whose feed leaves it
 * out: at most ten pages a run, a page at most once a day, the longest unread
 * first. A page that cannot be read changes nothing.
 */
async function readPageTimes(
  run: StoreRun,
  products: ReadonlyArray<{ handle: string; url: string }>,
): Promise<PageTimes | null> {
  const { pageResultTime } = run.store;
  if (!pageResultTime || run.dry || products.length === 0) return null;
  const read: PageTimes = {
    times: new Map(),
    log: { asked: [], pages_read: 0, times_found: 0, pages_refused: 0 },
  };
  const now = Date.now();
  const askedAt = await lastAsked(run, "result_time_pages", now);
  if (!askedAt) {
    read.log.problem =
      "the run log could not be read, so no page was asked for its result time";
    return read;
  }
  const due = dueForReading(products, askedAt, now, MAX_TIME_PAGES);
  await eachPage(run, due, read.log.asked, (handle, html) => {
    if (html === null) {
      read.log.pages_refused++;
      return;
    }
    read.log.pages_read++;
    const time = pageResultTime(html);
    if (time) read.log.times_found++;
    read.times.set(handle, time);
  });
  // These shops print a time on their pages. Most pages without one mean that
  // the pages are not in the shape we read, not that the shop states none.
  const { pages_read, times_found } = read.log;
  if (pages_read > 0 && times_found < pages_read / 2) {
    for (const [handle, time] of read.times)
      if (time === null) read.times.delete(handle);
    read.log.problem = `${times_found} of ${pages_read} pages read state a result time: their format may have changed, so no stored result time was removed`;
  }
  return read;
}

type Match = { product: StoreProduct; method: "url" | "exact" };

/**
 * Pairs stored tests with products: by address, then by the same full name.
 * An address match holds whatever the product is called now, so a rule about
 * titles can keep a product out but can never drop a test that is listed.
 *
 * A job that reads one page of the feed matches by address only: a test it
 * does not find may be on another page, and a new product with its name would
 * take the listing over until that page is read again.
 */
function matchTests(
  rows: readonly StoredTest[],
  products: readonly StoreProduct[],
  notTests: ReadonlyMap<string, string>,
  store: StoreRules,
  wholeFeed: boolean,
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
  if (!wholeFeed) return { matches, taken };
  // A provider that changes an address keeps the name. The name has to be the
  // same in full and belong to one product only.
  const byName = new Map<string, StoreProduct[]>();
  for (const product of products) {
    const handle = product.handle.toLowerCase();
    if (taken.has(handle) || notTests.has(handle)) continue;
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

const factsOf = (
  test: StoreTest,
  price: number,
  siteWide: ReadonlySet<string>,
): ListingFacts => ({
  ...test,
  name: test.title,
  price,
  // The product's own picture, or none: never a logo or a site-wide image.
  imageUrl: productPicture(test.imageUrl, siteWide),
});

/** The facts with this result time, or with none said when undefined. */
function withTime(
  { turnaround: _feed, ...facts }: ListingFacts,
  turnaround: string | null | undefined,
): ListingFacts {
  return turnaround === undefined ? facts : { ...facts, turnaround };
}

const moved = (stored: unknown, next: unknown): boolean =>
  Math.abs(Number(stored ?? 0) - Number(next ?? 0)) >= 0.005;

/** Reads the feed and brings the catalogue up to date with it. */
export async function runStoreSync(run: StoreRun): Promise<{
  status: RunStatus;
  /** 502 when the run could not read its source, else 200. */
  httpStatus: number;
  body: Record<string, unknown>;
}> {
  const { db, providerId, store, functionName, dry } = run;
  const stamp = new Date().toISOString();
  const outcome = new RunOutcome();
  const review = new ReviewItems();

  // The row is written first, so a run that is cut short leaves a trace.
  let runId: string | null = null;
  if (!dry) {
    const { data, error } = await db
      .from("scrape_runs")
      .insert({
        provider_id: providerId,
        scraper_function: functionName,
        status: "running",
        started_at: stamp,
      })
      .select("id")
      .maybeSingle();
    if (error) console.error(`[${functionName}] run log write failed`);
    runId = (data as { id?: string } | null)?.id ?? null;
  }
  const writer: ListingWriter = {
    db,
    providerId,
    changedBy: functionName,
    userAgent: run.userAgent,
    runId,
  };

  const { data, error: readError } = await db
    .from("provider_tests")
    .select(STORED_COLUMNS)
    .eq("provider_id", providerId)
    .order("created_at")
    .limit(CATALOGUE_LIMIT);
  if (readError) outcome.noSource("the stored catalogue could not be read");
  const stored = (data ?? []) as unknown as StoredTest[];
  const cut = stored.length >= CATALOGUE_LIMIT;
  if (cut) outcome.problem({ message: CATALOGUE_CUT });
  const active = stored.filter((row) => row.is_active !== false);
  const hidden = stored.filter((row) => row.is_active === false);
  const feed = await readFeed(run, outcome);
  const names = await loadBiomarkerNames(db);
  const check = new BiomarkerComparison(review, names, run.page ?? 1);

  const notTests = new Map<string, string>();
  for (const product of feed.products) {
    const reason = store.notATest(product);
    if (reason) notTests.set(product.handle.toLowerCase(), reason);
  }
  const tests = feed.products.filter(
    (product) => !notTests.has(product.handle.toLowerCase()),
  );
  const lacking = tests.filter((product) => store.lacksDetails?.(product));
  if (lacking.length > tests.length / 2)
    outcome.problem({
      message: `${lacking.length} of ${tests.length} tests in the feed do not say how the sample is taken: its format may have changed`,
    });
  // A feed that suddenly describes under half of its tests has changed its
  // format: emptying every stored description on its word would be a fault of
  // ours. The stored ones stay and the run says so.
  const described = tests.filter((product) =>
    descriptionFromHtml(product.body_html),
  );
  const keepDescriptions =
    tests.length > FEW_TESTS && described.length < tests.length / 2;
  if (keepDescriptions)
    outcome.problem({
      message: `${tests.length - described.length} of ${tests.length} tests in the feed have no description: its format may have changed, so no stored description was removed`,
    });
  // A picture the feed gives to many products, or many stored tests hold, is
  // the shop's and not a test's.
  const siteWidePictures = new Set([
    ...sharedPictures(
      tests.map((product) => (product.images ?? [])[0]?.src ?? null),
    ),
    ...sharedPictures(stored.map((row) => row.image_url)),
  ]);
  const { matches, taken } = matchTests(
    active,
    feed.products,
    notTests,
    store,
    run.page === null,
  );
  const doubt =
    feed.complete && !readError
      ? await pageInDoubt(run, feed.products.length, matches.size)
      : null;
  if (doubt) outcome.problem({ message: doubt });
  const handleOf = (row: StoredTest) =>
    shopifyProductHandle(row.url, store.domain);

  const added: Array<{ test_name: string; url: string; price: number }> = [];
  const broughtBack: Array<{ id: string; test_name: string; url: string }> = [];
  // Named only for a small shop: Medichecks sells 390 clinic visits.
  const notAdded: Array<{ handle: string; title: string; reason: string }> =
    notTests.size > MAX_NAMED
      ? []
      : feed.products.flatMap(({ handle, title }) => {
          const reason = notTests.get(handle.toLowerCase());
          return reason ? [{ handle, title, reason }] : [];
        });
  const decisions: Array<Record<string, unknown>> = [];
  let written = 0;
  /** Read, and found exactly as stored. */
  const unchanged: string[] = [];
  let filled = 0;
  let markedNotStated = 0;
  let pictures = 0;
  const renamed: Rename[] = [];
  /** Listed tests the feed gives no description for. */
  let undescribed = 0;

  const silent = store.pageOnlyWhenFeedSilent;
  const toRead = active.filter((row) => {
    const product = matches.get(row.id)?.product;
    return product && !(silent && store.read(product, names).turnaround);
  });
  // The tests that show no time come first.
  if (silent)
    toRead.sort(
      (a, b) =>
        Number(Boolean(a["turnaround_days_text"])) -
        Number(Boolean(b["turnaround_days_text"])),
    );
  const pageOf = (row: StoredTest) => {
    const handle = matches.get(row.id)!.product.handle.toLowerCase();
    return { handle, url: `${store.domain}/products/${handle}` };
  };
  const pageTimes = await readPageTimes(run, toRead.map(pageOf));
  const inFeed = active.filter((row) => matches.has(row.id));
  const pageReviews = await readPageReviews(run, inFeed.map(pageOf), runId);
  // A page that stops saying it has changed. Most of them at once have a new
  // layout, and the stored answers stay (removals.ts).
  const reviewRemovals = new Removals<StoredTest>();
  for (const row of inFeed) {
    const said = pageReviews?.reviews.get(pageOf(row).handle);
    if (said !== undefined)
      reviewRemovals.take(row, { gp_review_included: said });
  }
  const reviewGone = new Set(
    reviewRemovals.settle(outcome).map(({ row }) => row.id),
  );
  // A feed that suddenly states no time for over half of the tests that hold
  // one has changed its format: the stored times stay and the run says so.
  const timed = active.filter(
    (row) => row["turnaround_days_text"] && matches.has(row.id),
  );
  const untimed = store.pageResultTime
    ? 0
    : timed.filter((row) => {
        const product = matches.get(row.id)?.product;
        return product && store.read(product, names).turnaround === null;
      }).length;
  const keepTimes = untimed > FEW_TESTS && untimed > timed.length / 2;
  if (keepTimes)
    outcome.problem({
      message: `${untimed} of ${timed.length} tests no longer have a result time in the feed: its format may have changed, so no stored result time was removed`,
    });

  /**
   * The result time to store. A page beats the feed, except in a shop whose
   * pages are read only where the feed is silent. When the page was not read in
   * this run a stored time stays, because the page gave it.
   */
  const timeOf = (
    row: StoredTest,
    test: StoreTest,
  ): string | null | undefined => {
    const { turnaround } = test;
    if (!store.pageResultTime)
      return turnaround === null && keepTimes ? undefined : turnaround;
    if (silent && turnaround) return turnaround;
    const page = pageTimes?.times.get(test.handle.toLowerCase());
    if (page !== undefined) return page ?? turnaround ?? null;
    return row["turnaround_days_text"] ? undefined : (turnaround ?? undefined);
  };

  /**
   * The review to store. In a shop whose pages say it, the page that was read
   * decides, then the feed's text. Where the page was not read in this run a
   * stored answer stays, because a page gave it.
   */
  const reviewOf = (
    row: StoredTest,
    test: StoreTest,
  ): boolean | null | undefined => {
    if (!store.pageReview) return test.reviewed;
    const held = row["gp_review_included"] ?? null;
    const said = pageReviews?.reviews.get(test.handle.toLowerCase());
    if (said === undefined) return held === null ? test.reviewed : undefined;
    if (said !== null) return said;
    if (test.reviewed !== null) return test.reviewed;
    return held === null || reviewGone.has(row.id) ? null : undefined;
  };

  // Most prices in another unit are a fault of the feed. None is then written,
  // the few that look right included, and nothing is added.
  const priced = inFeed.flatMap((row) => {
    const next = store.read(matches.get(row.id)!.product, names).price;
    return next === null ? [] : [{ held: row.price, next }];
  });
  const priceDoubt = pricesInDoubt(priced);
  if (priceDoubt) outcome.problem({ message: priceDoubt });

  /** The columns to write for a stored test, its list included when empty. */
  const columnsFor = (
    row: StoredTest,
    test: StoreTest,
    price: number,
  ): Record<string, unknown> => {
    const listed = storedMarkers(row.biomarkers_list);
    const columns: Record<string, unknown> = {
      ...refreshedColumns(
        {
          ...withTime(
            factsOf(test, price, siteWidePictures),
            timeOf(row, test),
          ),
          reviewed: reviewOf(row, test),
        },
        row,
        stamp,
      ),
      ...test.extra?.(),
    };
    // A stored logo or site-wide picture is removed. The card has a fallback.
    if (row.image_url && !productPicture(row.image_url, siteWidePictures))
      columns["image_url"] = null;
    // A review and a number of foods are read from the same text.
    const unread = !test.description && keepDescriptions;
    if (unread)
      for (const column of Object.keys(descriptionColumns(null, stamp)))
        delete columns[column];
    if (unread && test.reviewed === null) delete columns["gp_review_included"];
    const asked: ComparedTest = {
      id: row.id,
      test_name: row.test_name,
      url: test.url,
      biomarkers_list: row.biomarkers_list,
      biomarker_count: row.biomarker_count,
      biomarker_count_qualifier: row["biomarker_count_qualifier"],
    };
    const compared = check.compare(asked, test.markers);
    if (listed.length === 0 && store.pageInFeed) {
      columns["biomarkers_not_stated"] = true;
      if (compared.outcome !== "fill") markedNotStated++;
    }
    Object.assign(columns, compared.columns);
    if (compared.outcome === "fill") filled++;
    // What the number counts: allergens, conditions or biomarkers.
    if (
      compared.outcome === "fill" ||
      compared.outcome === "replace" ||
      (listed.length === 0 && test.measures !== "biomarkers")
    )
      columns["measurement_type"] = test.measures;
    // Kept apart from the biomarker count: older pages, the assistant and the
    // public API would call 200 foods "200 biomarkers".
    if (test.foodCount !== undefined && !(unread && test.foodCount === null))
      columns["food_count"] = test.foodCount;
    return columns;
  };

  // 1. Tests we list. A row that is not in the feed is left as it is: its
  //    check date ages and the 72-hour rule hides it.
  for (const row of readError ? [] : active) {
    const match = matches.get(row.id);
    if (!match) {
      if (!feed.complete || run.page !== null) continue;
      review.add({
        kind: "listing",
        message: `Not in the provider's product feed. ${HIDDEN_LATER}`,
        ...(row.url ? { url: row.url } : {}),
        test_id: row.id,
        test_name: row.test_name,
      });
      check.notCompared(row, "the provider's feed no longer has this test");
      decisions.push({
        db_id: row.id,
        db_name: row.test_name,
        method: "",
        confident: false,
      });
      continue;
    }
    const test = store.read(match.product, names, row.biomarker_count);
    decisions.push({
      db_id: row.id,
      db_name: row.test_name,
      method: match.method,
      confident: test.price !== null,
      feed_title: test.title,
      url: test.url,
      base_price: test.price,
      turnaround_text: test.turnaround ?? null,
    });
    if (test.price === null) {
      // The shop lists it and sells no priced option: an answer, not a fault.
      outcome.unpriced();
      review.add({
        kind: "listing",
        message: NO_PRICE,
        url: test.url,
        test_id: row.id,
        test_name: row.test_name,
      });
      check.notCompared(row, "the feed has no price for this test");
      continue;
    }
    outcome.read();
    if (priceDoubt) {
      check.notCompared(row, "the price in the feed is in doubt");
      continue;
    }
    const refused = priceRefused({ held: row.price, next: test.price });
    if (refused) {
      check.notCompared(row, "the price in the feed is in doubt");
      review.add({
        kind: "price",
        message: refused,
        url: test.url,
        test_id: row.id,
        test_name: row.test_name,
      });
      continue;
    }
    const columns = columnsFor(row, test, test.price);
    const before = Number(row.price);
    if (before > 0 && Math.abs(test.price - before) / before > LARGE_PRICE_MOVE)
      review.add({
        kind: "price",
        message: `The price moved from £${before} to £${test.price}.`,
        url: test.url,
        test_id: row.id,
        test_name: row.test_name,
      });
    const doubt = notTests.get(match.product.handle.toLowerCase());
    if (doubt)
      review.add({
        kind: "listing",
        message: `The provider now describes this as ${doubt}. Check that it is still a test.`,
        url: test.url,
        test_id: row.id,
        test_name: row.test_name,
      });
    if (test.inStock === false)
      review.add({
        kind: "stock",
        message: "The provider shows this test as sold out.",
        url: test.url,
        test_id: row.id,
        test_name: row.test_name,
      });
    if (!test.description) {
      undescribed++;
      if (row["description"] && !keepDescriptions)
        review.add({
          kind: "listing",
          message: DESCRIPTION_REMOVED,
          url: test.url,
          test_id: row.id,
          test_name: row.test_name,
        });
    }
    const changes = changedColumns(row, columns);
    if (!dry && changes) {
      // The database works the total out when it stores the row, so it is read back.
      const { data: saved, error } = await db
        .from("provider_tests")
        .update(changes)
        .eq("id", row.id)
        .select("total_expected_cost");
      if (error) {
        outcome.problem({
          test: row.test_name,
          url: test.url,
          message: refusedWrite(row.test_name, error),
        });
        continue;
      }
      written++;
      const [stored] = (saved ?? []) as Array<{
        total_expected_cost?: number | string | null;
      }>;
      if (
        moved(row.price, columns["price"]) ||
        (stored !== undefined &&
          moved(row.total_expected_cost, stored.total_expected_cost))
      ) {
        // The history row takes its total from the stored test, in the database.
        const history = await db.from("provider_test_history").insert({
          provider_test_id: row.id,
          provider_id: providerId,
          test_name: row.test_name,
          price: columns["price"],
          scrape_source_url: test.url,
        });
        if (history.error)
          console.error(`[${functionName}] price history write failed`);
      }
    }
    const rename = await followRename(db, row, test.title, {
      review,
      outcome,
      url: test.url,
      stamps: { last_validated_at: stamp },
      dry,
    });
    if (rename) renamed.push(rename);
    if (dry) continue;
    if (!changes) {
      if (rename) written++;
      else unchanged.push(row.id);
    }
    // A picture is copied when none is stored, or when an earlier copy failed
    // and the listing still points at the provider's own address.
    const picture = productPicture(test.imageUrl, siteWidePictures);
    if (
      picture &&
      pictures < MAX_PICTURES &&
      (!productPicture(row.image_url, siteWidePictures) ||
        row.image_url === picture)
    ) {
      pictures++;
      const problem = await keepListingImage(writer, row.id, picture);
      if (problem) outcome.problem({ test: row.test_name, message: problem });
    }
  }
  const unmarked = await stampChecked(db, providerId, unchanged, {
    last_validated_at: stamp,
  });
  if (unmarked) outcome.problem({ message: unmarked });
  const missing = active.length - matches.size;
  if (
    feed.complete &&
    run.page === null &&
    missing > active.length * MISSING_LIMIT
  )
    outcome.problem({
      message: `${missing} of ${active.length} listed tests are not in the provider's feed`,
    });

  // 2. Tests on sale that we do not list. Nothing is added when either side
  //    was not read whole, when the feed's prices are in doubt, or when a
  //    person's decision cannot be checked.
  const canAdd =
    !readError && !cut && feed.complete && !priceDoubt && stored.length > 0;
  if (!readError && stored.length === 0)
    outcome.problem({
      message: "the stored catalogue is empty, so nothing was added",
    });
  const retired = canAdd
    ? await readRetired(
        db,
        providerId,
        hidden.map((row) => row.id),
      )
    : new Set<string>();
  if (retired === null)
    outcome.problem({
      message:
        "the change log could not be read, so no test was added or brought back",
    });
  const unlisted = tests.filter(
    (product) => !taken.has(product.handle.toLowerCase()),
  );
  for (const product of canAdd && retired ? unlisted : []) {
    const handle = product.handle.toLowerCase();
    const name = sameNameKey(product.title);
    // A stored test without an address was never a listing for this product.
    const before = hidden.filter((row) => {
      const address = handleOf(row);
      return (
        address === handle ||
        (address !== null && sameNameKey(row.test_name) === name)
      );
    });
    const [row] = before;
    const byHand = before.find((held) => !retired?.has(held.id));
    const test = store.read(product, names, row?.biomarker_count ?? null);
    const skip = (reason: string) =>
      notAdded.push({ handle: product.handle, title: test.title, reason });
    // Never the same product twice: if it moved, the old listing is hidden
    // once its page has gone, and comes back here at the new address.
    const twin = active.find((held) => sameNameKey(held.test_name) === name);
    if (twin) {
      skip("a listed test has this name at another address");
      review.add({
        kind: "listing",
        message:
          "The provider sells a product with the name of this test at another address.",
        url: test.url,
        test_id: twin.id,
        test_name: twin.test_name,
      });
      continue;
    }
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
    if (
      newPriceInDoubt(
        test.price,
        priced.length,
        stored.map((held) => held.price),
      )
    ) {
      skip(NEW_PRICE_IN_DOUBT);
      review.add({
        kind: "price",
        message: `Not added at £${test.price}: ${NEW_PRICE_IN_DOUBT}.`,
        url: test.url,
        test_name: test.title,
      });
      continue;
    }
    const refused = row && priceRefused({ held: row.price, next: test.price });
    if (refused) {
      skip("its price is too far from the one we hold");
      review.add({
        kind: "price",
        message: refused,
        url: test.url,
        test_id: row.id,
        test_name: row.test_name,
      });
      continue;
    }
    if (added.length + broughtBack.length >= MAX_ADDED) {
      skip("over the limit for one run, left for the next");
      continue;
    }
    if (row) {
      const columns = columnsFor(row, test, test.price);
      const result = dry
        ? null
        : await bringBackListing(
            writer,
            {
              id: row.id,
              test_name: row.test_name,
              price: row.price,
              url: row.url,
            },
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
      broughtBack.push({ id: row.id, test_name: row.test_name, url: test.url });
      continue;
    }
    const facts = factsOf(test, test.price, siteWidePictures);
    const result = dry
      ? null
      : await addListing(writer, {
          ...newListing(providerId, facts, stamp),
          ...test.extra?.(),
          ...store.newListingDefaults,
        });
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
    const about = { url: test.url, test_id: result.id, test_name: test.title };
    const gaps = notStated(facts);
    if (gaps.length > 0)
      review.add({
        kind: "listing",
        message: `Added. The provider does not state: ${gaps.join(", ")}.`,
        ...about,
      });
    if (!result.category)
      review.add({
        kind: "category",
        message:
          "Added without a category, because no rule matches the provider's section.",
        ...about,
      });
  }

  const { status } = outcome;
  const metadata = {
    ...(run.page === null ? {} : { page: run.page }),
    feed_products: feed.products.length,
    feed_sources: feed.sources,
    not_tests: notTests.size,
    matched: matches.size,
    ...(run.page === null ? { missing } : {}),
    added,
    brought_back: broughtBack,
    renamed,
    not_added: notAdded.slice(0, MAX_NAMED),
    biomarker_lists_filled: filled,
    biomarkers_not_stated_set: markedNotStated,
    without_description: undescribed,
    ...(pageTimes ? { result_time_pages: pageTimes.log } : {}),
    ...(pageReviews ? { review_pages: pageReviews.log } : {}),
    ...outcome.metadata(),
    ...check.metadata(),
    ...review.metadata(),
  };
  if (!dry) {
    const finished = {
      finished_at: new Date().toISOString(),
      status,
      tests_seen: matches.size + added.length + broughtBack.length,
      tests_new: added.length,
      tests_updated: written + broughtBack.length,
      tests_deactivated: 0,
      tests_unchanged: unchanged.length,
      errors: outcome.errors,
      metadata,
    };
    // Logging must never block the answer.
    const { error } = runId
      ? await db.from("scrape_runs").update(finished).eq("id", runId)
      : await db.from("scrape_runs").insert({
          provider_id: providerId,
          scraper_function: functionName,
          started_at: stamp,
          ...finished,
        });
    if (error) console.error(`[${functionName}] run log write failed`);
  }
  const answer = runAnswer(status, outcome.errors);
  return {
    status,
    httpStatus: answer.httpStatus,
    body: {
      ok: status !== "error",
      ...(answer.error ? { error: answer.error } : {}),
      provider: providerId,
      dry,
      status,
      errors: outcome.errors,
      db_active: active.length,
      written,
      ...metadata,
      decisions,
    },
  };
}
