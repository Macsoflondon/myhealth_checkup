// mhc-randox-scrape — price and catalogue sync for Randox Health, read from
// the product pages its sitemap lists.
//
// Each run reads the next window of pages: with no ?offset= it starts where
// the last logged run stopped and wraps round, so every page is read across
// the day's runs. Products in provider_test_exclusions are never read. This
// function never writes image_url: randox-kit-images owns Randox pictures.
// ./AGENTS.md says why the rules are what they are.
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
import { loadBiomarkerNames } from "../_shared/scrape/biomarker-names.ts";
import { clinicianReview } from "../_shared/scrape/clinician-review.ts";
import {
  collectionColumns,
  collectionMethod,
  type CollectionRoutes,
} from "../_shared/scrape/collection-routes.ts";
import { descriptionColumns } from "../_shared/scrape/description.ts";
import { htmlToText } from "../_shared/scrape/html.ts";
import {
  type ListingFacts,
  newListing,
  notStated,
  REFRESHED_COLUMNS,
  wasPriceColumns,
} from "../_shared/scrape/listing-row.ts";
import { HeldPrices } from "../_shared/scrape/held-prices.ts";
import {
  NEW_PRICE_IN_DOUBT,
  newPriceInDoubt,
  notATestTitle,
  type Rename,
  sameNameKey,
} from "../_shared/scrape/listing-rules.ts";
import {
  addListing,
  CATALOGUE_CUT,
  CATALOGUE_LIMIT,
  followRename,
} from "../_shared/scrape/listing-writes.ts";
import {
  type FetchedPage,
  isGone,
  pageReader,
} from "../_shared/scrape/page-fetch.ts";
import { resultTimeColumns } from "../_shared/scrape/parseTurnaround.ts";
import {
  parseRandoxOwnDescription,
  randoxRemoved,
  readRandoxProduct,
} from "../_shared/scrape/randox-product-state.ts";
import { Removals } from "../_shared/scrape/removals.ts";
import { deriveRandoxSample } from "../_shared/scrape/randoxSample.ts";
import {
  BiomarkerComparison,
  ReviewItems,
  storedMarkers,
} from "../_shared/scrape/review-items.ts";
import {
  HIDDEN_LATER,
  NO_PRICE,
  runAnswer,
  RunOutcome,
  unreadReason,
} from "../_shared/scrape/run-outcome.ts";
import {
  changedColumns,
  refusedWrite,
  stampChecked,
  writeRemovals,
} from "../_shared/scrape/stored-changes.ts";
import { SYNC_USER_AGENT } from "../_shared/scrape/user-agent.ts";

const FUNCTION_NAME = "mhc-randox-scrape";
const PROVIDER = "randox";
const SITEMAP = "https://randoxhealth.com/sitemap.xml";
const PRODUCT_PAGE = /\/en-GB\/product\//i;
const NOT_PRODUCTS = /gift-card|corporate|training|refer-a-friend/i;
const DEFAULT_LIMIT = 40;
/** No page is requested after this, so the run always gets to its log. */
const TIME_BUDGET_MS = 100_000;
/** A larger price move is written, and listed for a person to look at. */
const LARGE_PRICE_MOVE = 0.4;

interface StoredTest {
  id: string;
  test_name: string;
  url: string | null;
  price: number | string | null;
  is_active?: boolean | null;
  biomarker_count: number | null;
  biomarkers_list?: unknown;
  [column: string]: unknown;
}

const STORED_COLUMNS = [
  "id",
  "test_name",
  "is_active",
  "biomarker_count",
  "biomarker_count_qualifier",
  "biomarkers_list",
  "url_verified",
  "collection_method",
  ...REFRESHED_COLUMNS,
].join(", ");

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json" },
  });

const wholeNumber = (value: string | null): number | null => {
  const parsed = Number(value ?? "");
  return value !== null && Number.isSafeInteger(parsed) && parsed >= 0
    ? parsed
    : null;
};

/** "clinic/psa-test" from a product address, as the exclusion list holds it. */
const productPath = (url: string | null): string =>
  /\/product\/(.+)$/i
    .exec((url ?? "").replace(/[?#].*$/, "").replace(/\/+$/, ""))?.[1]
    ?.toLowerCase() ?? "";
/** The last part of the address, which names the product on its own. */
const slugOf = (url: string | null): string =>
  productPath(url).split("/").pop() ?? "";

/** Randox files a kit under /product/home/ and a clinic test under /clinic/. */
const isHomeKit = (url: string | null): boolean =>
  productPath(url).startsWith("home/");
/** Its price covers the kit, or the appointment. */
const routesOf = (url: string): CollectionRoutes =>
  isHomeKit(url) ? { kit: 0 } : { clinic: 0 };

/**
 * Product addresses in the sitemap, or why there are none. Always in the same
 * order, because each run reads the next window of the list: a product the
 * sitemap moved between two runs could fall in neither.
 */
async function productUrls(
  fetchPage: (url: string) => Promise<FetchedPage>,
): Promise<{ urls: string[]; problem: string }> {
  const sitemap = await fetchPage(SITEMAP);
  if (sitemap.status !== 200)
    return { urls: [], problem: unreadReason(sitemap.status) };
  const addresses = (xml: string) =>
    [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((match) =>
      (match[1] ?? "").trim(),
    );
  let found = addresses(sitemap.text);
  if (/<sitemapindex/i.test(sitemap.text)) {
    const parts: string[] = [];
    for (const url of found) {
      const part = await fetchPage(url);
      if (part.status !== 200)
        return { urls: [], problem: unreadReason(part.status) };
      parts.push(...addresses(part.text));
    }
    found = parts;
  }
  const urls = [...new Set(found)]
    .filter((url) => PRODUCT_PAGE.test(url) && !NOT_PRODUCTS.test(url))
    .sort();
  return { urls, problem: urls.length > 0 ? "" : "it lists no products" };
}

Deno.serve(
  withInvocationLog(FUNCTION_NAME, async (req) => {
    const params = new URL(req.url).searchParams;
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey)
      return new Response("not configured", { status: 503 });
    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const auth = await checkMhcSyncSecret(req, supabase, FUNCTION_NAME);
    const refused = syncRefusal(auth);
    if (refused) return refused;

    // ?dry=1 reads everything, writes nothing and returns what a run would do.
    const dry = params.get("dry") === "1";
    const limit = Math.max(
      1,
      wholeNumber(params.get("limit")) ?? DEFAULT_LIMIT,
    );
    const startedAt = new Date().toISOString();
    const stamp = startedAt;
    const deadline = Date.now() + TIME_BUDGET_MS;
    const outcome = new RunOutcome();
    const fetchPage = pageReader(SYNC_USER_AGENT);
    const review = new ReviewItems();

    const { data, error: readError } = await supabase
      .from("provider_tests")
      .select(STORED_COLUMNS)
      .eq("provider_id", PROVIDER)
      .limit(CATALOGUE_LIMIT);
    if (readError) outcome.noSource("the stored catalogue could not be read");
    else if (!data?.length)
      outcome.problem({
        message: "the stored catalogue is empty, so nothing was added",
      });
    const stored = (data ?? []) as unknown as StoredTest[];
    const cut = stored.length >= CATALOGUE_LIMIT;
    if (cut) outcome.problem({ message: CATALOGUE_CUT });
    const active = stored.filter((row) => row.is_active !== false);
    const hidden = stored.filter((row) => row.is_active === false);

    const { data: exclusions, error: exclusionError } = await supabase
      .from("provider_test_exclusions")
      .select("product_path")
      .eq("provider_id", PROVIDER);
    if (exclusionError)
      outcome.problem({
        message: "the exclusion list could not be read, so nothing was added",
      });
    const excluded = new Set(
      ((exclusions ?? []) as Array<{ product_path: string | null }>).map(
        ({ product_path }) =>
          (product_path ?? "").toLowerCase().replace(/\/+$/, ""),
      ),
    );

    const sitemap = await productUrls(fetchPage);
    if (sitemap.problem)
      outcome.noSource(`the sitemap could not be read: ${sitemap.problem}`);
    const urls = sitemap.urls.filter((url) => !excluded.has(productPath(url)));

    let offset = wholeNumber(params.get("offset"));
    if (offset === null) {
      const { data: last } = await supabase
        .from("scrape_runs")
        .select("metadata")
        .eq("provider_id", PROVIDER)
        .eq("scraper_function", FUNCTION_NAME)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const run = (last as { metadata?: Record<string, unknown> } | null)
        ?.metadata;
      const next = Number(run?.["offset"]) + Number(run?.["limit"]);
      offset = Number.isSafeInteger(next) && next >= 0 ? next : 0;
      if (urls.length > 0 && offset >= urls.length) offset = 0;
    }
    const part = Math.floor(offset / limit) + 1;
    const names = await loadBiomarkerNames(supabase);
    const check = new BiomarkerComparison(review, names, part);

    const added: Array<{ test_name: string; url: string; price: number }> = [];
    const notAdded: Array<{ url: string; title: string; reason: string }> = [];
    const seen: Array<Record<string, unknown>> = [];
    let written = 0;
    /** Read, and found exactly as stored. */
    const unchanged: string[] = [];
    const removals = new Removals<StoredTest>();
    let filled = 0;
    const renamed: Rename[] = [];
    /** Listed tests whose page gives no description. */
    let undescribed = 0;

    /** Every write waits until the window's prices are known to be in pounds. */
    const prices = new HeldPrices();
    /** New products, added once the listed ones have shown that. */
    const newcomers: Array<() => Promise<void>> = [];

    // Without the exclusions or our own list, a listed or excluded product
    // could be added by mistake.
    const canAdd = !exclusionError && !cut && stored.length > 0;
    const window = readError ? [] : urls.slice(offset, offset + limit);
    if (urls.length > 0 && window.length === 0 && !readError)
      outcome.noSource("there is no product page at this offset");
    let reached = 0;
    for (const url of window) {
      if (Date.now() >= deadline) break;
      reached++;
      // The address decides which test this is. A name decides only when the
      // address is new and the name is the same in full.
      let row = active.find(
        (test) => productPath(test.url) === productPath(url),
      );
      const page = await fetchPage(url);
      const skip = (title: string, reason: string) =>
        notAdded.push({ url, title, reason });
      // The whole path: a home kit's address that opens the clinic test of the
      // same name holds another price and another way to give the sample.
      const answeredElsewhere =
        page.status === 200 && productPath(page.finalUrl) !== productPath(url);
      // Only a listed test that is withdrawn counts as gone: the sitemap keeps
      // products Randox withdrew long ago, and they say nothing new.
      const withdrawn = Boolean(row) && randoxRemoved(page.text);
      if (isGone(page.status) || answeredElsewhere || withdrawn) {
        outcome.gone();
        const reason = answeredElsewhere
          ? "the address now opens another page"
          : "the page no longer exists";
        if (row) {
          check.notCompared(row, reason);
          review.add({
            kind: "listing",
            message: `Randox: ${reason}. ${HIDDEN_LATER}`,
            url,
            test_id: row.id,
            test_name: row.test_name,
          });
        } else skip("", reason);
        continue;
      }
      if (page.status !== 200) {
        const message = unreadReason(page.status);
        outcome.unread({
          url,
          ...(row ? { test: row.test_name } : {}),
          message,
        });
        if (row) check.notCompared(row, message);
        continue;
      }
      const product = readRandoxProduct(page.text);
      row ??= product
        ? active.find(
            (test) =>
              sameNameKey(test.test_name) === sameNameKey(product.name) &&
              !urls.some(
                (other) => productPath(other) === productPath(test.url),
              ),
          )
        : undefined;
      if (!product || product.price === null) {
        const reason = product
          ? "no price on the page"
          : "no product on the page";
        if (row) {
          check.notCompared(row, reason);
          if (product) {
            // The product is there and is not for sale: an answer.
            outcome.unpriced();
            review.add({
              kind: "listing",
              message: NO_PRICE,
              url,
              test_id: row.id,
              test_name: row.test_name,
            });
          } else outcome.unread({ url, test: row.test_name, message: reason });
        } else {
          // Randox's sitemap keeps a few withdrawn products.
          outcome.read();
          skip(product?.name ?? "", reason);
        }
        continue;
      }
      outcome.read();
      const { price, inStock } = product;
      const text = htmlToText(page.text);
      const { markers } = product;
      const description = parseRandoxOwnDescription(page.text);
      const { turnaround } = product;
      const sample = deriveRandoxSample(
        url,
        text,
        description,
        product.name,
        markers.list ? [...markers.list] : [],
      );

      if (!row) {
        const notATest = notATestTitle(product.name);
        // The same address, or the same name when Randox gave it a new one.
        const off =
          hidden.find((test) => productPath(test.url) === productPath(url)) ??
          hidden.find(
            (test) =>
              productPath(test.url) !== "" &&
              sameNameKey(test.test_name) === sameNameKey(product.name),
          );
        if (notATest) skip(product.name, notATest);
        else if (off) {
          skip(product.name, "switched off here");
          review.add({
            kind: "listing",
            message: "On sale at Randox, but switched off here. It stays off.",
            url,
            test_id: off.id,
            test_name: off.test_name,
          });
        } else if (!canAdd) skip(product.name, "nothing is added in this run");
        else {
          newcomers.push(async () => {
            if (
              newPriceInDoubt(
                price,
                prices.read,
                stored.map((test) => test.price),
              )
            ) {
              skip(product.name, NEW_PRICE_IN_DOUBT);
              review.add({
                kind: "price",
                message: `Not added at £${price}: ${NEW_PRICE_IN_DOUBT}.`,
                url,
                test_name: product.name,
              });
              return;
            }
            const facts: ListingFacts = {
              name: product.name,
              handle: slugOf(url),
              url,
              price,
              wasPrice: product.wasPrice,
              inStock,
              routes: routesOf(url),
              fee: null,
              sample,
              turnaround,
              description,
              markers,
              measures: "biomarkers",
              reviewed: clinicianReview(description),
              sections: [
                isHomeKit(url)
                  ? { key: "home", label: "Home tests" }
                  : { key: "clinic", label: "Clinic tests" },
              ],
              imageUrl: null,
            };
            const result = dry
              ? null
              : await addListing(
                  {
                    db: supabase,
                    providerId: PROVIDER,
                    changedBy: FUNCTION_NAME,
                    userAgent: SYNC_USER_AGENT,
                  },
                  newListing(PROVIDER, facts, stamp),
                );
            if (result && !result.added) {
              const reason =
                result.reason === "exists"
                  ? "a listing with this name or address already exists"
                  : result.reason === "excluded"
                    ? "on the owner's exclusion list"
                    : "the database refused it";
              skip(product.name, reason);
              if (result.reason === "failed")
                outcome.problem({
                  test: product.name,
                  url,
                  message: `not added: ${reason}`,
                });
              return;
            }
            added.push({ test_name: product.name, url, price });
            if (!result) return;
            for (const problem of result.problems)
              outcome.problem({ test: product.name, message: problem });
            const about = {
              url,
              test_id: result.id,
              test_name: product.name,
            };
            // Its picture comes from randox-kit-images.
            const gaps = notStated(facts).filter((gap) => gap !== "picture");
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
          });
        }
        continue;
      }

      const listed = row;
      const write = async (): Promise<void> => {
        const before = Number(listed.price);
        const about = { url, test_id: listed.id, test_name: listed.test_name };
        if (before > 0 && Math.abs(price - before) / before > LARGE_PRICE_MOVE)
          review.add({
            kind: "price",
            message: `The price moved from £${before} to £${price}.`,
            ...about,
          });
        if (inStock === false)
          review.add({
            kind: "stock",
            message: "The provider shows this test as sold out.",
            ...about,
          });
        const columns: Record<string, unknown> = {
          url,
          scrape_source_url: url,
          url_verified: true,
          price,
          base_price: price,
          price_not_stated: false,
          last_validated_at: stamp,
          ...collectionColumns(routesOf(url)),
          // From the product's own record, never from a cross-sell on the page.
          gp_review_included: clinicianReview(description),
          // The record's own was price, or empty: never one from an older run.
          ...wasPriceColumns(price, product.wasPrice),
        };
        if (isHomeKit(listed.url) !== isHomeKit(url)) {
          // The test went from the clinic to a home kit, or back. A sample the
          // new page does not state is not stated: the old one was another kind.
          columns["sample_type"] = null;
          columns["collection_method"] = collectionMethod(
            routesOf(url),
            sample,
          );
        }
        if (inStock !== null) columns["in_stock"] = inStock;
        // The record's own time, or not stated: never one from an older run.
        Object.assign(columns, resultTimeColumns(turnaround));
        if (sample) columns["sample_type"] = sample;
        // The product record's own words, or empty.
        Object.assign(columns, descriptionColumns(description, stamp));
        if (!description) undescribed++;
        const compared = check.compare(
          {
            id: listed.id,
            test_name: listed.test_name,
            url,
            biomarkers_list: listed.biomarkers_list,
            biomarker_count: listed.biomarker_count,
            biomarker_count_qualifier: listed["biomarker_count_qualifier"],
          },
          markers,
        );
        if (storedMarkers(listed.biomarkers_list).length === 0)
          columns["biomarkers_not_stated"] = true;
        Object.assign(columns, compared.columns);
        if (compared.outcome === "fill") filled++;
        seen.push({
          test_name: listed.test_name,
          url,
          price,
          in_stock: inStock,
        });
        // What the page no longer states is removed once the window is read.
        const changes = removals.take(listed, changedColumns(listed, columns));
        if (!dry && changes) {
          const { error } = await supabase
            .from("provider_tests")
            .update(changes)
            .eq("id", listed.id);
          if (error) {
            outcome.problem({
              test: listed.test_name,
              url,
              message: refusedWrite(listed.test_name, error),
            });
            return;
          }
          written++;
        }
        const rename = await followRename(supabase, listed, product.name, {
          review,
          outcome,
          url,
          stamps: { last_validated_at: stamp },
          dry,
        });
        if (rename) renamed.push(rename);
        if (dry || changes) return;
        if (rename) written++;
        else unchanged.push(listed.id);
      };
      prices.take(listed.price, price, {
        write,
        leave: (why) => {
          check.notCompared(listed, "the price on the page is in doubt");
          if (why)
            review.add({
              kind: "price",
              message: why,
              url,
              test_id: listed.id,
              test_name: listed.test_name,
            });
        },
      });
    }
    if (await prices.settle(outcome)) for (const add of newcomers) await add();
    const removed = await writeRemovals(removals, {
      db: supabase,
      outcome,
      review,
      dry,
    });
    /** Tests where a removal was the only change: written, and still stamped. */
    const onlyRemoved = removed.filter((id) => unchanged.includes(id)).length;
    written += onlyRemoved;
    const unmarked = await stampChecked(supabase, PROVIDER, unchanged, {
      last_validated_at: stamp,
    });
    if (unmarked) outcome.problem({ message: unmarked });
    if (reached < window.length)
      outcome.unread({
        message: `${window.length - reached} of ${window.length} pages were not read in time`,
      });

    const metadata = {
      total_product_urls: urls.length,
      existing_active: active.length,
      excluded_urls: sitemap.urls.filter((url) =>
        excluded.has(productPath(url)),
      ),
      offset,
      // The next run starts at offset + limit, so a window that could not be
      // read, or was cut short, is read again.
      limit:
        window.length === 0 ? 0 : reached < window.length ? reached : limit,
      added,
      renamed,
      not_added: notAdded.slice(0, 50),
      biomarker_lists_filled: filled,
      without_description: undescribed,
      ...outcome.metadata(),
      ...check.metadata(),
      ...review.metadata(),
    };
    if (!dry) {
      // Logging must never block the answer.
      const { error } = await supabase.from("scrape_runs").insert({
        provider_id: PROVIDER,
        scraper_function: FUNCTION_NAME,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status: outcome.status,
        tests_seen: seen.length + added.length,
        tests_new: added.length,
        tests_updated: written,
        tests_deactivated: 0,
        tests_unchanged: unchanged.length - onlyRemoved,
        errors: outcome.errors,
        metadata,
      });
      if (error) console.error(`[${FUNCTION_NAME}] run log write failed`);
    }
    const answer = runAnswer(outcome.status, outcome.errors);
    return json(
      {
        ok: outcome.status !== "error",
        ...(answer.error ? { error: answer.error } : {}),
        provider: PROVIDER,
        dry,
        status: outcome.status,
        errors: outcome.errors,
        written,
        ...metadata,
        tests: seen,
      },
      answer.httpStatus,
    );
  }),
);
