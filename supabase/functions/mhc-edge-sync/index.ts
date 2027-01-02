// mhc-edge-sync: six-hourly refresh of EDGE (sports-blood-tests) prices.
//
// 2026-11-27 (platform screening): replaces the GitHub workflow
// edge-price-sync.yml, which failed on every run from 22:10 UTC on 7 Nov 2026
// with "EDGE source HTTP 403" because sportsbloodtests.co.uk refuses GitHub's
// runner addresses. Supabase edge functions are accepted. The logic follows
// scripts/edge-price-sync.ts: discover products from /blood-tests/, parse each
// page with the shared EDGE parser (a Deno copy of src/lib/edge-source.ts),
// store the result time it states, upsert the tests that changed through
// _shared/provider-upsert.ts, mark the others as checked in one statement,
// and deactivate a listing only
// when the whole catalogue was read and written and its own page answers 404
// or 410. Each run is logged to scrape_runs as "mhc-edge-sync".
//
// Auth: the x-mhc-sync-secret header, checked by _shared/mhc-auth.ts against
// Vault mhc_sync_secret. Called by pg_cron job mhc-edge and by the admin
// manual price sync. Until 30/12/2026 it was deployed by hand from outside the
// repository.
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkMhcSyncSecret, syncRefusal } from "../_shared/mhc-auth.ts";
import { getErrorMessage } from "../_shared/errors.ts";
import {
  upsertProviderTests,
  type ProviderTestRow,
  type SupabaseLike,
} from "../_shared/provider-upsert.ts";
import {
  EDGE_ORIGIN,
  edgeLinks,
  parseEdgeProduct,
} from "../_shared/scrape/edge-source.ts";
import { readRetired } from "../_shared/scrape/listing-writes.ts";
import {
  type PricePair,
  priceRefused,
  pricesInDoubt,
  sameNameKey,
} from "../_shared/scrape/listing-rules.ts";
import { readMarkerEntries } from "../_shared/scrape/normaliseBiomarkers.ts";
import { Removals } from "../_shared/scrape/removals.ts";
import { ReviewItems } from "../_shared/scrape/review-items.ts";
import { robotsGate } from "../_shared/scrape/robots.ts";
import { ROBOTS_REFUSED, unreadReason } from "../_shared/scrape/run-outcome.ts";
import { turnaroundColumns } from "../_shared/scrape/parseTurnaround.ts";
import {
  changedColumns,
  stampChecked,
} from "../_shared/scrape/stored-changes.ts";
import { limitedText } from "../_shared/limited-body.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const PROVIDER_ID = "sports-blood-tests";
const USER_AGENT =
  "Mozilla/5.0 (compatible; myhealthcheckup-sync/1.0; +https://myhealthcheckup.co.uk)";
/** The part of that name a robots.txt group would use. */
const ROBOTS_NAME = "myhealthcheckup-sync";
const PAGE_PAUSE_MS = 250;
const RUN_BUDGET_MS = 100_000;

type ExistingRow = {
  id: string;
  provider_test_id: string | null;
  url: string | null;
  is_active: boolean;
  test_name: string;
} & Record<string, unknown>;

/** What a run writes, read back so that an unchanged test is not written. */
const STORED_COLUMNS = [
  "id",
  "provider_test_id",
  "test_name",
  "is_active",
  "price",
  "base_price",
  "url",
  "scrape_source_url",
  "price_not_stated",
  "description",
  "description_scraped",
  "description_source",
  "biomarkers_list",
  "biomarkers_not_stated",
  "biomarker_count",
  "turnaround_days_text",
  "turnaround_raw",
  "turnaround_days",
  "turnaround_hours",
  "turnaround_unit",
  "turnaround_not_stated",
  "gp_review_included",
].join(", ");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The result time columns for the phrase a page states. A page that states
 * none adds no column, so the stored time stays.
 */
const resultTimeColumns = (stated: string | null) => {
  const columns = turnaroundColumns(stated);
  return stated && columns
    ? {
        ...columns,
        turnaround_days_text: stated,
        turnaround_not_stated: false,
      }
    : {};
};

const productPath = (url: string): string | null => {
  try {
    const u = new URL(url);
    return u.origin === EDGE_ORIGIN &&
      /^\/blood-tests\/[^/]+\/[^/]+\/?$/.test(u.pathname)
      ? u.pathname.replace(/\/$/, "")
      : null;
  } catch {
    return null;
  }
};

Deno.serve(
  withInvocationLog("mhc-edge-sync", async (req: Request) => {
    const url = new URL(req.url);
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey)
      return json({ error: "Not configured" }, 503);
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const auth = await checkMhcSyncSecret(req, supabase, "mhc-edge-sync");
    const refused = syncRefusal(auth);
    if (refused) return refused;
    if (url.searchParams.get("provider") !== PROVIDER_ID) {
      return json({ error: "Unknown provider" }, 400);
    }
    const dry = url.searchParams.get("dry") === "1";

    const started = Date.now();
    const startedAt = new Date(started).toISOString();
    const errors: string[] = [];
    /** Facts most pages stopped stating at once: the run is "partial". */
    const doubts: string[] = [];
    const rows: ProviderTestRow[] = [];
    /** The tests that are new, or whose page says something else than we hold. */
    const changed: ProviderTestRow[] = [];
    /** Read, and found exactly as stored. */
    const unchanged: string[] = [];
    let testsNew = 0;
    let testsUpdated = 0;
    let testsDeactivated = 0;
    const review = new ReviewItems();
    const allowed = robotsGate(ROBOTS_NAME);

    /** A listing record that could not be written, as the run's error. */
    const record = async (
      row: ExistingRow,
      type: "delisted_auto" | "relisted_auto",
      reason?: string,
    ): Promise<void> => {
      const active = type === "relisted_auto";
      const { error } = await supabase.from("product_change_log").insert({
        provider_test_id: row.id,
        provider_id: PROVIDER_ID,
        change_type: type,
        old_value: {
          is_active: !active,
          test_name: row.test_name,
          price: row["price"],
          url: row.url,
        },
        new_value: { is_active: active, ...(reason ? { reason } : {}) },
        changed_by: "mhc-edge-sync",
      });
      if (error)
        errors.push(`${row.test_name}: the change could not be recorded`);
    };

    /** Why the run stopped, in our own words. The detail goes to the log. */
    let stopped: string | null = null;
    const stop: (sentence: string) => never = (sentence) => {
      stopped = sentence;
      throw new Error(sentence);
    };

    const fetchPage = async (pageUrl: string): Promise<string> => {
      if (Date.now() - started > RUN_BUDGET_MS) {
        stop("The EDGE pages were not read in time");
      }
      if (!(await allowed(pageUrl))) stop(unreadReason(ROBOTS_REFUSED));
      await sleep(PAGE_PAUSE_MS);
      try {
        const res = await fetch(pageUrl, {
          signal: AbortSignal.timeout(20_000),
          headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
        });
        if (res.ok) return await limitedText(res);
        await res.body?.cancel();
        console.warn(`[mhc-edge-sync] HTTP ${res.status}: ${pageUrl}`);
        stopped = `${unreadReason(res.status)}: ${pageUrl}`;
      } catch (error) {
        console.error(`[mhc-edge-sync] ${pageUrl}:`, getErrorMessage(error));
        stopped = `EDGE did not answer in full: ${pageUrl}`;
      }
      return stop(stopped);
    };

    try {
      const { data: existing, error } = await supabase
        .from("provider_tests")
        .select(STORED_COLUMNS)
        .eq("provider_id", PROVIDER_ID);
      if (error) stop("The stored EDGE tests could not be read");
      const stored = (existing ?? []) as unknown as ExistingRow[];
      if (!stored.length) stop("No EDGE test is stored, so none was read");

      const urls = edgeLinks(
        await fetchPage(`${EDGE_ORIGIN}/blood-tests/`),
        "blood-tests",
      );
      if (!urls.length || urls.length > 100) {
        stop(
          "EDGE's list of tests could not be read, so the stored tests stay as they are",
        );
      }
      // A person's decision always wins: only a test a job switched off comes
      // back (listing-rules.ts).
      const hidden = stored.filter((row) => !row.is_active);
      const retired = await readRetired(
        supabase,
        PROVIDER_ID,
        hidden.map((row) => row.id),
      );
      if (!retired)
        stop(
          "The record of who switched the hidden EDGE tests off could not be read",
        );
      const comingBack: ExistingRow[] = [];
      const prices: PricePair[] = [];
      const removals = new Removals<ExistingRow>();
      const read: Array<{ row: ProviderTestRow; match?: ExistingRow }> = [];
      const onSale = new Set(urls.map(productPath));
      /** Stored tests whose own address is no longer in EDGE's list. */
      const left = stored.filter(
        ({ url: held }) => held && !onSale.has(productPath(held)),
      );
      for (const sourceUrl of urls) {
        const html = await fetchPage(sourceUrl);
        stopped = `The page has no test name or no price: ${sourceUrl}`;
        const product = parseEdgeProduct(html, sourceUrl);
        stopped = null;
        // The address decides which test a page is. At an address we do not
        // hold, the same name in full is the test that left its own: it keeps
        // its id, its alerts and the decision of who switched it off.
        const named = left.filter(
          (row) => sameNameKey(row.test_name) === sameNameKey(product.name),
        );
        const match =
          stored.find(
            (row) => row.url && productPath(row.url) === productPath(sourceUrl),
          ) ??
          named.find((row) => row.is_active) ??
          named[0];
        if (match && left.includes(match)) {
          left.splice(left.indexOf(match), 1);
          if (match.is_active)
            review.add({
              kind: "listing",
              message:
                "The provider moved this test to a new address. We followed it.",
              url: sourceUrl,
              test_id: match.id,
              test_name: match.test_name,
            });
        }
        const slug = new URL(sourceUrl).pathname
          .split("/")
          .filter(Boolean)
          .at(-1);
        if (!slug) stop("An EDGE page address does not name its test");
        if (match && !match.is_active) {
          if (!retired.has(match.id)) {
            review.add({
              kind: "listing",
              message:
                "On sale at the provider, but switched off here by a person. It stays off.",
              url: sourceUrl,
              test_id: match.id,
              test_name: match.test_name,
            });
            continue;
          }
          comingBack.push(match);
        }
        if (!match) testsNew++;
        else prices.push({ held: match.price, next: product.price });
        // The filter every sync's list passes: headings are no biomarkers.
        const { names: markers } = readMarkerEntries(product.markers);
        const row: ProviderTestRow = {
          provider_id: PROVIDER_ID,
          provider_test_id: match?.provider_test_id ?? `${PROVIDER_ID}-${slug}`,
          test_name: product.name,
          price: product.price,
          base_price: product.price,
          url: sourceUrl,
          scrape_source_url: sourceUrl,
          scraped_at: new Date().toISOString(),
          is_active: true,
          price_not_stated: false,
          ...(product.description
            ? {
                description: product.description,
                description_scraped: product.description,
                description_source: "scraped_verbatim",
              }
            : {}),
          ...(markers.length
            ? { biomarkers_list: markers, biomarkers_not_stated: false }
            : {}),
          // The number the page states, and never below the names we show.
          ...(product.biomarkerCount !== null || markers.length
            ? {
                biomarker_count: Math.max(
                  product.biomarkerCount ?? 0,
                  markers.length,
                ),
              }
            : {}),
          ...resultTimeColumns(product.resultTime),
          // Written on every page that has the list, so a review it no longer
          // names does not stay claimed.
          ...(product.reviewed === undefined
            ? {}
            : { gp_review_included: product.reviewed }),
          // Collection, cost and accreditation fields are kept, not inferred.
          // The database rules own the category of a test we already hold.
          ...(match
            ? {}
            : {
                canonical_category: sourceUrl.includes("/hormones/")
                  ? "hormones"
                  : "sports-performance",
                data_status: "partial",
              }),
        };
        if (match && product.reviewed !== undefined)
          removals.take(match, { gp_review_included: product.reviewed });
        rows.push(row);
        read.push({ row, ...(match ? { match } : {}) });
      }
      // One page that no longer names the review has changed. Most of them at
      // once word it another way, and the stored answers stay (removals.ts).
      const gone = new Set(
        removals
          .settle({ problem: ({ message }) => void doubts.push(message) })
          .map(({ row }) => row),
      );
      for (const { row, match } of read) {
        const refused =
          match && priceRefused({ held: match.price, next: Number(row.price) });
        if (refused) {
          review.add({
            kind: "price",
            message: refused,
            url: String(row.url),
            test_id: match.id,
            test_name: match.test_name,
          });
          if (comingBack.includes(match))
            comingBack.splice(comingBack.indexOf(match), 1);
          continue;
        }
        if (
          match?.["gp_review_included"] != null &&
          row["gp_review_included"] === null &&
          !gone.has(match)
        )
          delete row["gp_review_included"];
        const { provider_id: _provider, ...columns } = row;
        if (match && !changedColumns(match, columns)) unchanged.push(match.id);
        else changed.push(row);
      }

      const doubt = pricesInDoubt(prices);
      if (doubt) {
        // Nothing was written, so nothing is new either.
        testsNew = 0;
        stop(doubt);
      }

      if (dry) {
        return json({
          dry: true,
          tests: rows.map((r) => ({
            name: r.test_name,
            price: r.price,
            url: r.url,
          })),
        });
      }

      const applied = await upsertProviderTests(
        supabase as unknown as SupabaseLike,
        PROVIDER_ID,
        changed,
        `${PROVIDER_ID}-`,
      );
      errors.push(...applied.errors);
      testsUpdated = Math.max(0, applied.upsertedCount - testsNew);
      const unmarked = await stampChecked(supabase, PROVIDER_ID, unchanged, {
        scraped_at: new Date().toISOString(),
      });
      if (unmarked) errors.push(unmarked);
      if (applied.errors.length === 0)
        for (const row of comingBack) await record(row, "relisted_auto");

      // Only a fully read and written catalogue may remove a listing, and only
      // when its own page confirms removal. A missing index link is not proof.
      if (!errors.length && !doubts.length) {
        const sourceIds = new Set(rows.map((r) => r.provider_test_id));
        for (const row of stored) {
          if (
            !row.is_active ||
            !row.provider_test_id ||
            sourceIds.has(row.provider_test_id)
          )
            continue;
          if (!row.url || !productPath(row.url)) continue;
          if (!(await allowed(row.url))) continue;
          await sleep(PAGE_PAUSE_MS);
          const res = await fetch(row.url, {
            signal: AbortSignal.timeout(20_000),
            headers: { "User-Agent": USER_AGENT },
          });
          await res.body?.cancel();
          if (![404, 410].includes(res.status)) continue;
          const { error: deactivateError } = await supabase
            .from("provider_tests")
            .update({ is_active: false })
            .eq("provider_id", PROVIDER_ID)
            .eq("provider_test_id", row.provider_test_id);
          if (deactivateError)
            errors.push(
              `${row.test_name}: its page is gone, and it could not be switched off`,
            );
          else {
            testsDeactivated++;
            await record(row, "delisted_auto", unreadReason(res.status));
          }
        }
      }
    } catch (e) {
      console.error("[mhc-edge-sync] run stopped:", getErrorMessage(e));
      errors.push(
        stopped ??
          "The EDGE sync stopped because of an error. Details are in the function logs.",
      );
    }

    /** What a person reads: what stopped the run, then what it left alone. */
    const told = [...errors, ...doubts];
    if (dry)
      return json({ dry: true, errors: told }, errors.length ? 502 : 200);

    const { error: logError } = await supabase.from("scrape_runs").insert({
      provider_id: PROVIDER_ID,
      scraper_function: "mhc-edge-sync",
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      status: errors.length ? "error" : doubts.length ? "partial" : "success",
      tests_seen: rows.length,
      tests_new: errors.length ? 0 : testsNew,
      tests_updated: testsUpdated,
      tests_deactivated: testsDeactivated,
      tests_unchanged: unchanged.length,
      errors: told.map((message) => ({ message })),
      metadata: review.metadata(),
    });
    if (logError)
      console.error("[mhc-edge-sync] run log failed", logError.message);

    return json(
      {
        ok: errors.length === 0,
        provider: PROVIDER_ID,
        tests_seen: rows.length,
        tests_new: errors.length ? 0 : testsNew,
        tests_updated: testsUpdated,
        tests_deactivated: testsDeactivated,
        errors: told,
        // The call log keeps this one sentence, and the health check emails it.
        ...(errors[0] ? { error: errors[0] } : {}),
      },
      errors.length ? 502 : 200,
    );
  }),
);
