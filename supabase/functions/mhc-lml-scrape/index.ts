// mhc-lml-scrape — price and catalogue sync for London Medical Laboratory,
// read from its product pages one at a time.
//
// Every run refreshes the tests we list, compares their biomarker lists with
// the provider's, follows a page that moved, adds tests that are new in the
// shop and brings back tests a job had retired. The rules are in
// ../_shared/scrape/listing-rules.ts and lml-product.ts; ./AGENTS.md says why.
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
import { collectionColumns } from "../_shared/scrape/collection-routes.ts";
import {
  type ListingFacts,
  newListing,
  notStated,
  REFRESHED_COLUMNS,
  refreshedColumns,
  type ShopSection,
} from "../_shared/scrape/listing-row.ts";
import {
  productPicture,
  sharedPictures,
} from "../_shared/scrape/listing-image.ts";
import { HeldPrices } from "../_shared/scrape/held-prices.ts";
import {
  notATestTitle,
  priceRefused,
  type Rename,
  sameNameKey,
} from "../_shared/scrape/listing-rules.ts";
import {
  addListing,
  bringBackListing,
  CATALOGUE_CUT,
  CATALOGUE_LIMIT,
  followRename,
  keepListingImage,
  type ListingWriter,
  readRetired,
} from "../_shared/scrape/listing-writes.ts";
import {
  LML_LIST_URL,
  LML_SECTIONS_URL,
  lmlHandle,
  type LmlProduct,
  lmlProductUrls,
  lmlSections,
  readLmlProduct,
} from "../_shared/scrape/lml-product.ts";
import { isGone, pageReader } from "../_shared/scrape/page-fetch.ts";
import {
  BiomarkerComparison,
  ReviewItems,
  storedMarkers,
} from "../_shared/scrape/review-items.ts";
import { Removals } from "../_shared/scrape/removals.ts";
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

const FUNCTION_NAME = "mhc-lml-scrape";
const PROVIDER = "london-medical-laboratory";
const DEFAULT_LIMIT = 40;
/** New product pages read in one run. */
const MAX_NEW_PAGES = 15;
const MAX_PICTURES = 10;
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
  measurement_type?: string | null;
  sample_type?: string | null;
  image_url?: string | null;
  source_section?: string | null;
  [column: string]: unknown;
}

const STORED_COLUMNS = [
  "id",
  "test_name",
  "is_active",
  "biomarker_count",
  "biomarker_count_qualifier",
  "biomarkers_list",
  "measurement_type",
  "image_url",
  "source_section",
  "last_validated_at",
  "url_verified",
  ...REFRESHED_COLUMNS,
].join(", ");

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json" },
  });

const wholeNumber = (value: string | null, fallback: number): number => {
  const parsed = Number(value ?? "");
  return value !== null && Number.isSafeInteger(parsed) && parsed >= 0
    ? parsed
    : fallback;
};

const factsOf = (
  product: LmlProduct,
  url: string,
  price: number,
  sections: ShopSection[],
): ListingFacts => ({
  ...product,
  handle: lmlHandle(url) ?? "",
  url,
  price,
  sections,
});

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
    const offset = wholeNumber(params.get("offset"), 0);
    const limit = wholeNumber(params.get("limit"), DEFAULT_LIMIT);
    const startedAt = new Date().toISOString();
    const stamp = startedAt;
    const deadline = Date.now() + TIME_BUDGET_MS;
    const outcome = new RunOutcome();
    const fetchPage = pageReader(SYNC_USER_AGENT);
    const review = new ReviewItems();
    const writer: ListingWriter = {
      db: supabase,
      providerId: PROVIDER,
      changedBy: FUNCTION_NAME,
      userAgent: SYNC_USER_AGENT,
    };

    // Oldest check first, so every page gets its turn when the catalogue is
    // longer than one run.
    const { data, error: readError } = await supabase
      .from("provider_tests")
      .select(STORED_COLUMNS)
      .eq("provider_id", PROVIDER)
      .order("last_validated_at", { ascending: true, nullsFirst: true })
      .limit(CATALOGUE_LIMIT);
    if (readError) outcome.noSource("the stored catalogue could not be read");
    const stored = (data ?? []) as unknown as StoredTest[];
    const cut = stored.length >= CATALOGUE_LIMIT;
    if (cut) outcome.problem({ message: CATALOGUE_CUT });
    const active = stored.filter((row) => row.is_active !== false);
    const hidden = stored.filter((row) => row.is_active === false);
    // An address many stored tests share is the shop's picture, not a test's.
    const siteWidePictures = sharedPictures(stored.map((row) => row.image_url));
    const withPage = active.filter((row) => lmlHandle(row.url) !== null);
    const slice = withPage.slice(offset, offset + limit);
    for (const row of active) {
      if (lmlHandle(row.url) === null)
        outcome.problem({
          test: row.test_name,
          message: "the listing has no product address",
        });
    }
    const names = await loadBiomarkerNames(supabase);
    const check = new BiomarkerComparison(review, names);

    let written = 0;
    /** Read, and found exactly as stored. */
    const unchanged: string[] = [];
    const removals = new Removals<StoredTest>();
    /** Tests where a removal was the only change: written, and still stamped. */
    let onlyRemoved = 0;
    let marked = 0;
    /** Writes what the pages read since the last call no longer state. */
    const finishRemovals = async (): Promise<void> => {
      const removed = await writeRemovals(removals, {
        db: supabase,
        outcome,
        review,
        dry,
      });
      const only = removed.filter((id) => unchanged.includes(id)).length;
      onlyRemoved += only;
      written += only;
    };
    /** Marks the tests found as stored since the last call as checked. */
    const markChecked = async (): Promise<void> => {
      await finishRemovals();
      const problem = await stampChecked(
        supabase,
        PROVIDER,
        unchanged.slice(marked),
        { last_validated_at: stamp },
      );
      marked = unchanged.length;
      if (problem) outcome.problem({ message: problem });
    };
    let filled = 0;
    const renamed: Rename[] = [];
    let pictures = 0;
    /** Listed tests whose page gives no description. */
    let undescribed = 0;
    const seen: Array<Record<string, unknown>> = [];
    const gone: StoredTest[] = [];
    const moved: Array<{
      id: string;
      test_name: string;
      from: string;
      to: string;
    }> = [];
    const added: Array<{ test_name: string; url: string; price: number }> = [];
    const broughtBack: Array<{ id: string; test_name: string; url: string }> =
      [];
    const notAdded: Array<{ url: string; title: string; reason: string }> = [];

    /** Every write waits until the shop's prices are known to be in pounds. */
    const prices = new HeldPrices();

    /** Reads what the page states over a listed test. Its write waits. */
    const refresh = (
      row: StoredTest,
      product: LmlProduct,
      url: string,
    ): void => {
      if (product.price === null) {
        // The product is there and is not for sale: an answer.
        outcome.unpriced();
        review.add({
          kind: "listing",
          message: NO_PRICE,
          url,
          test_id: row.id,
          test_name: row.test_name,
        });
        check.notCompared({ ...row, url }, "the page shows no price");
        return;
      }
      outcome.read();
      const { price } = product;
      prices.take(row.price, price, {
        write: () => store(row, product, price, url),
        leave: (why) => {
          check.notCompared(
            { ...row, url },
            "the price on the page is in doubt",
          );
          if (why)
            review.add({
              kind: "price",
              message: why,
              url,
              test_id: row.id,
              test_name: row.test_name,
            });
        },
      });
    };

    /** Writes what the page states over a listed test. */
    const store = async (
      row: StoredTest,
      product: LmlProduct,
      price: number,
      url: string,
    ): Promise<void> => {
      const facts = factsOf(product, url, price, []);
      const columns: Record<string, unknown> = {
        ...refreshedColumns(facts, row, stamp),
        url_verified: true,
      };
      // A stored logo or site-wide picture is removed. The card has a fallback.
      const kept = productPicture(row.image_url, siteWidePictures);
      if (row.image_url && !kept) columns["image_url"] = null;
      const before = Number(row.price);
      if (before > 0 && Math.abs(price - before) / before > LARGE_PRICE_MOVE)
        review.add({
          kind: "price",
          message: `The price moved from £${before} to £${price}.`,
          url,
          test_id: row.id,
          test_name: row.test_name,
        });
      if (!product.description) undescribed++;
      const listed = storedMarkers(row.biomarkers_list).length > 0;
      if (
        listed &&
        (row.measurement_type ?? "biomarkers") !== product.measures
      ) {
        check.notCompared(
          { ...row, url },
          `our list holds ${row.measurement_type}, the page names only the panel`,
        );
      } else {
        if (!listed) columns["biomarkers_not_stated"] = true;
        const compared = check.compare(
          { ...row, biomarkers_list: row.biomarkers_list, url },
          product.markers,
        );
        Object.assign(columns, compared.columns);
        if (compared.outcome === "fill") filled++;
        if (!listed) columns["measurement_type"] = product.measures;
      }
      seen.push({
        test_name: row.test_name,
        url,
        price,
        turnaround: product.turnaround,
        ...collectionColumns(product.routes),
      });
      // What the page no longer states is removed once the pages are read.
      const changes = removals.take(row, changedColumns(row, columns));
      if (!dry && changes) {
        const { error } = await supabase
          .from("provider_tests")
          .update(changes)
          .eq("id", row.id);
        if (error) {
          outcome.problem({
            test: row.test_name,
            url,
            message: refusedWrite(row.test_name, error),
          });
          return;
        }
        written++;
      }
      const rename = await followRename(supabase, row, product.name, {
        review,
        outcome,
        url,
        stamps: { last_validated_at: stamp },
        dry,
      });
      if (rename) renamed.push(rename);
      if (dry) return;
      if (!changes) {
        if (rename) written++;
        else unchanged.push(row.id);
      }
      if (
        product.imageUrl &&
        pictures < MAX_PICTURES &&
        (!kept || row.image_url === product.imageUrl)
      ) {
        pictures++;
        const problem = await keepListingImage(
          writer,
          row.id,
          product.imageUrl,
        );
        if (problem) outcome.problem({ test: row.test_name, message: problem });
      }
    };

    // 1. The shop's own lists of products. Its "all" page leaves products
    // out (three of 37 on 29/12/2026), so every section is read as well.
    const listPage = readError
      ? { status: 0, text: "", finalUrl: LML_LIST_URL }
      : await fetchPage(LML_LIST_URL);
    const onSaleByHandle = new Map<string, string>();
    for (const url of lmlProductUrls(listPage.text))
      onSaleByHandle.set(lmlHandle(url) ?? "", url);
    if (!readError && onSaleByHandle.size === 0)
      outcome.unread({
        url: LML_LIST_URL,
        message: `the shop's product list could not be read: ${
          listPage.status === 200
            ? "it names no products"
            : unreadReason(listPage.status)
        }`,
      });

    // 2. Tests we list.
    let reached = 0;
    for (const row of slice) {
      if (Date.now() >= deadline) break;
      reached++;
      const url = row.url ?? "";
      const page = await fetchPage(url);
      const finalHandle = lmlHandle(page.finalUrl);
      const compared = { ...row, url };
      if (
        isGone(page.status) ||
        (page.status === 200 && finalHandle === null)
      ) {
        outcome.gone();
        gone.push(row);
        check.notCompared(compared, "the provider's page no longer exists");
        continue;
      }
      if (page.status !== 200) {
        const message = unreadReason(page.status);
        outcome.unread({ url, test: row.test_name, message });
        check.notCompared(compared, message);
        continue;
      }
      const product = readLmlProduct(page.text);
      if (!product) {
        const message = "the page has no product record";
        outcome.unread({ url, test: row.test_name, message });
        check.notCompared(compared, message);
        continue;
      }
      if (finalHandle !== lmlHandle(url)) {
        // The address now opens another page. It is the same test only when
        // the name is the same in full.
        if (sameNameKey(product.name) !== sameNameKey(row.test_name)) {
          outcome.gone();
          gone.push(row);
          check.notCompared(compared, "the address now opens another product");
          continue;
        }
        moved.push({
          id: row.id,
          test_name: row.test_name,
          from: url,
          to: page.finalUrl,
        });
      }
      refresh(
        row,
        product,
        finalHandle === lmlHandle(url) ? url : page.finalUrl,
      );
    }
    if (reached < slice.length)
      outcome.unread({
        message: `${slice.length - reached} of ${slice.length} pages were not read in time`,
      });

    await prices.settle(outcome);
    await markChecked();

    // The sections are read after the listed tests, so a slow shop cannot
    // keep a listed price from being refreshed.
    const sectionsOf = new Map<string, ShopSection[]>();
    if (!readError) {
      const sectionList = await fetchPage(LML_SECTIONS_URL);
      const sections = lmlSections(sectionList.text);
      if (sections.length === 0)
        outcome.unread({
          url: LML_SECTIONS_URL,
          message: `the shop's sections could not be read, so a product only a section lists may be missing: ${
            sectionList.status === 200
              ? "the page names no sections"
              : unreadReason(sectionList.status)
          }`,
        });
      for (const [index, section] of sections.entries()) {
        if (Date.now() >= deadline) {
          outcome.unread({
            message: `${sections.length - index} of ${sections.length} shop sections were not read in time`,
          });
          break;
        }
        const page = await fetchPage(section.url);
        // A section the shop has just removed is an answer, not a failure.
        if (isGone(page.status)) continue;
        if (page.status !== 200) {
          outcome.unread({
            url: section.url,
            message: `the shop section ${section.label} could not be read: ${unreadReason(page.status)}`,
          });
          continue;
        }
        for (const url of lmlProductUrls(page.text)) {
          const key = lmlHandle(url) ?? "";
          sectionsOf.set(key, [
            ...(sectionsOf.get(key) ?? []),
            { key: section.key, label: section.label },
          ]);
          if (!onSaleByHandle.has(key)) onSaleByHandle.set(key, url);
        }
      }
    }
    const onSale = [...onSaleByHandle.values()];

    // 3. Products on sale that no listed test points at.
    const listedHandles = new Set(
      active
        .filter((row) => !gone.includes(row))
        .map((row) => lmlHandle(row.url)),
    );
    for (const move of moved) listedHandles.add(lmlHandle(move.to));
    const unlisted = onSale.filter((url) => !listedHandles.has(lmlHandle(url)));
    const canAdd = !readError && !cut && !prices.doubt && stored.length > 0;
    if (!readError && stored.length === 0)
      outcome.problem({
        message: "the stored catalogue is empty, so nothing was added",
      });
    const retired = canAdd
      ? await readRetired(
          supabase,
          PROVIDER,
          hidden.map((row) => row.id),
        )
      : new Set<string>();
    if (retired === null)
      outcome.problem({
        message:
          "the change log could not be read, so no test was added or brought back",
      });

    for (const [index, url] of (canAdd && retired ? unlisted : []).entries()) {
      const handle = lmlHandle(url) ?? "";
      const skip = (title: string, reason: string) =>
        notAdded.push({ url, title, reason });
      if (index >= MAX_NEW_PAGES || Date.now() >= deadline) {
        skip("", "left for the next run");
        continue;
      }
      const page = await fetchPage(url);
      const product = page.status === 200 ? readLmlProduct(page.text) : null;
      if (!product) {
        if (isGone(page.status)) skip("", "the page does not exist");
        else {
          skip("", "the page could not be read");
          outcome.unread({
            url,
            message:
              page.status === 200
                ? "the page has no product record"
                : unreadReason(page.status),
          });
        }
        continue;
      }
      const name = sameNameKey(product.name);
      const relocated = gone.find((row) => sameNameKey(row.test_name) === name);
      if (relocated) {
        gone.splice(gone.indexOf(relocated), 1);
        moved.push({
          id: relocated.id,
          test_name: relocated.test_name,
          from: relocated.url ?? "",
          to: url,
        });
        refresh(relocated, product, url);
        await prices.release(1);
        continue;
      }
      const notATest =
        notATestTitle(product.name) ??
        (collectionColumns(product.routes)
          ? null
          : "sold with no way to give a sample");
      if (notATest) {
        skip(product.name, notATest);
        continue;
      }
      if (product.price === null) {
        skip(product.name, "no price on the page");
        continue;
      }
      const before = hidden.filter(
        (row) =>
          lmlHandle(row.url) === handle ||
          (lmlHandle(row.url) !== null && sameNameKey(row.test_name) === name),
      );
      const byHand = before.find((row) => !retired?.has(row.id));
      if (byHand) {
        skip(product.name, "switched off here by a person");
        review.add({
          kind: "listing",
          message:
            "On sale at the provider, but switched off here by a person. It stays off.",
          url,
          test_id: byHand.id,
          test_name: byHand.test_name,
        });
        continue;
      }
      const waits = prices.refusesNew(product.price, stored);
      if (waits) {
        skip(product.name, waits);
        review.add({
          kind: "price",
          message: `Not added at £${product.price}: ${waits}.`,
          url,
          test_name: product.name,
        });
        continue;
      }
      const [row] = before;
      const refused =
        row && priceRefused({ held: row.price, next: product.price });
      if (refused) {
        skip(product.name, "its price is too far from the one we hold");
        review.add({
          kind: "price",
          message: refused,
          url,
          test_id: row.id,
          test_name: row.test_name,
        });
        continue;
      }
      outcome.read();
      const needsSection = !row || !row.source_section;
      const facts = factsOf(
        product,
        url,
        product.price,
        needsSection ? (sectionsOf.get(handle) ?? []) : [],
      );
      if (row) {
        const columns: Record<string, unknown> = {
          ...refreshedColumns(facts, row, stamp),
          url_verified: true,
          data_status: "partial",
        };
        const compared = check.compare(
          { ...row, biomarkers_list: row.biomarkers_list, url },
          product.markers,
        );
        Object.assign(columns, compared.columns);
        if (compared.outcome === "fill") filled++;
        const result = dry
          ? null
          : await bringBackListing(
              writer,
              { ...row, price: row.price, url: row.url },
              columns,
            );
        if (result && !result.back) {
          skip(product.name, `not brought back: ${result.reason}`);
          if (result.reason === "failed")
            outcome.problem({
              test: row.test_name,
              url,
              message: "could not be brought back",
            });
          continue;
        }
        for (const problem of result?.problems ?? [])
          outcome.problem({ test: row.test_name, message: problem });
        broughtBack.push({ id: row.id, test_name: row.test_name, url });
        continue;
      }
      const result = dry
        ? null
        : await addListing(writer, newListing(PROVIDER, facts, stamp));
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
        else
          review.add({
            kind: "listing",
            message: `Not added: ${reason}.`,
            url,
            test_name: product.name,
          });
        continue;
      }
      added.push({ test_name: product.name, url, price: product.price });
      if (!result) continue;
      for (const problem of result.problems)
        outcome.problem({ test: product.name, message: problem });
      const gaps = notStated(facts);
      if (gaps.length > 0)
        review.add({
          kind: "listing",
          message: `Added. The provider's page does not state: ${gaps.join(", ")}.`,
          url,
          test_id: result.id,
          test_name: product.name,
        });
      if (!result.category)
        review.add({
          kind: "category",
          message:
            "Added without a category, because no rule matches the provider's section.",
          url,
          test_id: result.id,
          test_name: product.name,
        });
    }
    // Tests found at a new address, held back when their prices are in doubt.
    if (!prices.doubt) await prices.settle(outcome);
    await markChecked();
    for (const move of moved)
      review.add({
        kind: "listing",
        message:
          "The provider moved this test to a new address. We followed it.",
        url: move.to,
        test_id: move.id,
        test_name: move.test_name,
      });
    for (const row of gone)
      review.add({
        kind: "listing",
        message: `The provider's page no longer exists. ${HIDDEN_LATER}`,
        ...(row.url ? { url: row.url } : {}),
        test_id: row.id,
        test_name: row.test_name,
      });

    const metadata = {
      candidates: withPage.length,
      offset,
      limit,
      /** Listed tests left for the next run, oldest check first. */
      not_reached: withPage.length - offset - reached,
      products_on_sale: onSale.length,
      moved,
      added,
      brought_back: broughtBack,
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
        tests_seen: seen.length + added.length + broughtBack.length,
        tests_new: added.length,
        tests_updated: written + broughtBack.length,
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
