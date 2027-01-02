// mhc-shopify-sync — price and catalogue sync for Clinilabs, and for Lola
// Health.
//
// ?provider=clinilabs reads its Shopify feed: see ../_shared/scrape/store-sync.ts.
// ?provider=lola-health reads no feed. Lola left Shopify around 10/12/2026, so
// the sync reads its sitemap and product pages, one at a time: see
// ../_shared/scrape/lola-page-sync.ts. ./AGENTS.md says why the rules are what
// they are.
//
// The description is always the provider's own text, word for word. It is
// never rewritten.
//
// Auth: ../_shared/mhc-auth.ts accepts only the x-mhc-sync-secret header,
// compared in constant time against Vault mhc_sync_secret. A ?secret= address
// is refused (401). No secret is committed here.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { getErrorMessage } from "../_shared/errors.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { checkMhcSyncSecret, syncRefusal } from "../_shared/mhc-auth.ts";
import { loadBiomarkerNames } from "../_shared/scrape/biomarker-names.ts";
import { acknowledgeBrokenUrlAlertsFor } from "../_shared/scrape/broken-url-alerts.ts";
import {
  addListing,
  CATALOGUE_CUT,
  CATALOGUE_LIMIT,
  followRename,
} from "../_shared/scrape/listing-writes.ts";
import {
  type LolaCategoryMap,
  lolaHandle,
  type LolaNewRow,
  type LolaPageSyncReport,
  type LolaStoredRow,
  runLolaPageSync,
} from "../_shared/scrape/lola-page-sync.ts";
import {
  BiomarkerComparison,
  ReviewItems,
} from "../_shared/scrape/review-items.ts";
import { pageReader } from "../_shared/scrape/page-fetch.ts";
import { NO_PRICE, RunOutcome } from "../_shared/scrape/run-outcome.ts";
import { STORES } from "../_shared/scrape/store-products.ts";
import { runStoreSync } from "../_shared/scrape/store-sync.ts";
import { stampChecked } from "../_shared/scrape/stored-changes.ts";
import { SYNC_USER_AGENT } from "../_shared/scrape/user-agent.ts";

declare const EdgeRuntime:
  { waitUntil: (task: Promise<unknown>) => void } | undefined;

/**
 * Lola page sync writes are ON. Matched rows get price, base_price,
 * in_stock and fresh last_validated_at / scraped_at when the page says
 * something new, and only the two dates when it does not.
 * A page with collection variants also sets the collection fee type, the fee
 * amount and both draw costs. The database works the total out.
 * Eligible new blood tests are inserted; gift cards and MRI scans never
 * are (rule in ../_shared/scrape/lola-page-sync.ts). With this false
 * the sync writes nothing to provider_tests and only records what it found.
 */
export const LOLA_PAGE_SYNC_WRITES = true;
const LOLA_PAGE_SYNC_BUDGET_MS = 300_000;
const LOLA_PAGE_TIMEOUT_MS = 10_000;
const FUNCTION_NAME = "mhc-shopify-sync";
const LOLA = "lola-health";
const CLINILABS = "clinilabs";
/**
 * Lola's marker lists are compared a quarter at a time, one quarter in each of
 * the day's four runs. Reading a list out of a page of up to 1 MB costs about
 * seven times as much processor time as reading its price, and a run has two
 * seconds in all.
 */
const LOLA_COMPARE_PARTS = 4;
export const lolaComparePart = (now: Date): number =>
  Math.floor(now.getUTCHours() / (24 / LOLA_COMPARE_PARTS)) + 1;

type Db = SupabaseClient;

/** Row ids the last completed Lola run found gone (first of the two runs). */
async function lolaPreviousPending(
  supabase: Db,
  runId: string | null,
): Promise<string[]> {
  const { data } = await supabase
    .from("scrape_runs")
    .select("id, metadata")
    .eq("provider_id", LOLA)
    .eq("scraper_function", FUNCTION_NAME)
    .in("status", ["success", "partial"])
    .order("started_at", { ascending: false })
    .limit(3);
  const previous = ((data ?? []) as Array<{ id: string; metadata: unknown }>)
    .filter((run) => run.id !== runId)
    .map((run) => run.metadata as Record<string, unknown> | null)
    .find((metadata) => metadata && metadata["dry_run"] !== true);
  const sync = previous?.["lola_page_sync"] as
    { delisting?: { pending_ids?: unknown } } | undefined;
  const ids = sync?.delisting?.pending_ids;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string")
    : [];
}

async function lolaPageSync(
  supabase: Db,
  runId: string | null,
  writes: boolean,
) {
  const outcome = new RunOutcome();
  const review = new ReviewItems();
  const part = lolaComparePart(new Date());
  const check = new BiomarkerComparison(
    review,
    await loadBiomarkerNames(supabase),
    part,
  );
  const writer = {
    db: supabase,
    providerId: LOLA,
    changedBy: FUNCTION_NAME,
    userAgent: SYNC_USER_AGENT,
    runId,
  };
  let report: LolaPageSyncReport | null = null;
  let alertsClosed = 0;
  /** Test names by product address, for the run log. */
  const nameOf = new Map<string, string>();
  /** Why the run stopped, in our own words. The detail goes to the log. */
  let stopped: string | null = null;
  const stop: (sentence: string) => never = (sentence) => {
    stopped = sentence;
    throw new Error(sentence);
  };
  try {
    const { data, error } = await supabase
      .from("provider_tests")
      .select(
        [
          "id, url, test_name, price, total_expected_cost, in_stock",
          "original_price, was_price",
          "clinic_phlebotomy_cost, home_phlebotomy_cost",
          "collection_fee_type, collection_fee_amount",
          "home_kit_available, clinic_visit_available, home_phlebotomy_option",
          "biomarkers_list, biomarker_count, biomarker_count_qualifier, is_active",
          // What the product record states, compared a quarter at a time.
          "gp_review_included, description, description_scraped, description_source",
          "turnaround_days_text, turnaround_raw, turnaround_days",
          "turnaround_hours, turnaround_unit, turnaround_not_stated",
        ].join(", "),
      )
      .eq("provider_id", LOLA)
      .order("last_validated_at", { ascending: true, nullsFirst: true })
      .limit(CATALOGUE_LIMIT);
    if (error) stop("the stored catalogue could not be read");
    type Stored = LolaStoredRow & Record<string, unknown>;
    const stored = (data ?? []) as unknown as Stored[];
    const active = stored.filter((row) => row["is_active"] !== false);
    for (const row of stored)
      nameOf.set(lolaHandle(row.url) ?? "", row.test_name ?? "");
    const cut = stored.length >= CATALOGUE_LIMIT;
    if (cut) outcome.problem({ message: CATALOGUE_CUT });
    const readPage = pageReader(SYNC_USER_AGENT, {
      timeoutMs: LOLA_PAGE_TIMEOUT_MS,
      accept: "text/html,application/xml,*/*",
    });
    // This run's quarter, by address, so each test falls in the same one.
    const due = new Map(
      active
        .map((row) => [lolaHandle(row.url), row] as const)
        .filter((entry): entry is readonly [string, Stored] => !!entry[0])
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .filter((_, index) => index % LOLA_COMPARE_PARTS === part - 1),
    );
    const asCompared = (row: LolaStoredRow) => ({
      id: row.id,
      test_name: row.test_name ?? "",
      url: row.url,
      biomarkers_list: row.biomarkers_list,
      biomarker_count: row.biomarker_count ?? null,
      biomarker_count_qualifier: row.biomarker_count_qualifier,
    });
    const compared = new Set<string>();
    // The existing section mapping decides a new row's category.
    const categoryMap: LolaCategoryMap = {};
    const { data: sections, error: sectionError } = await supabase
      .from("provider_section_category_map")
      .select("source_section, canonical_category, needs_review")
      .eq("provider_id", LOLA)
      .limit(500);
    if (sectionError) stop("the category rules could not be read");
    for (const section of (sections ?? []) as Array<{
      source_section: string;
      canonical_category: string;
      needs_review: boolean;
    }>)
      categoryMap[section.source_section] = {
        canonical_category: section.canonical_category,
        needs_review: section.needs_review === true,
      };
    report = await runLolaPageSync({
      categoryMap,
      fetchText: readPage,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: Date.now,
      deadline: Date.now() + LOLA_PAGE_SYNC_BUDGET_MS,
      rows: active,
      inactiveRows: stored.filter((row) => row["is_active"] === false),
      writes,
      compare: {
        wants: (handle) => due.has(handle),
        run: (row, published) => {
          compared.add(row.id);
          return check.compare(asCompared(row), published).columns;
        },
      },
      rename: (row, title, url) => {
        const now = new Date().toISOString();
        return followRename(supabase, row, title, {
          review,
          outcome,
          url,
          stamps: { last_validated_at: now, scraped_at: now },
          dry: !writes,
        });
      },
      insert: async (row: LolaNewRow) => {
        if (!writes || cut) return false;
        const result = await addListing(writer, row);
        if (!result.added) {
          outcome.problem({
            test: row.test_name,
            url: row.url,
            message:
              result.reason === "exists"
                ? "a listing with this name or address already exists"
                : result.reason === "excluded"
                  ? "on the exclusion list, not added"
                  : "insert failed",
          });
          return false;
        }
        for (const message of result.problems)
          outcome.problem({ test: row.test_name, message });
        return true;
      },
      previousPendingIds: writes
        ? await lolaPreviousPending(supabase, runId)
        : [],
      checked: async (ids, at) =>
        writes &&
        (await stampChecked(supabase, LOLA, ids, {
          last_validated_at: at,
          scraped_at: at,
        })) === null,
      update: async (row, patch) => {
        if (!writes) return false;
        // The database works the total out when it stores the row.
        const { data: saved, error: updateError } = await supabase
          .from("provider_tests")
          .update(patch)
          .eq("id", row.id)
          .eq("provider_id", LOLA)
          .select("total_expected_cost");
        if (updateError) return false;
        const [now] = (saved ?? []) as Array<{ total_expected_cost?: unknown }>;
        const before = (row as Stored)["total_expected_cost"];
        const moved = (a: unknown, b: unknown) =>
          Math.abs(Number(a ?? 0) - Number(b ?? 0)) >= 0.005;
        if (
          moved(row.price, patch.price) ||
          (now && moved(before, now.total_expected_cost))
        ) {
          const history = await supabase.from("provider_test_history").insert({
            provider_test_id: row.id,
            provider_id: LOLA,
            test_name: row.test_name,
            price: patch.price,
            scrape_source_url: row.url,
          });
          if (history.error)
            console.error(`[${FUNCTION_NAME}] price history write failed`);
        }
        return true;
      },
      deactivate: async (row, reason) => {
        if (!writes) return false;
        const { error: updateError } = await supabase
          .from("provider_tests")
          .update({
            is_active: false,
            data_status: "stale",
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.id)
          .eq("provider_id", LOLA);
        if (updateError) {
          outcome.problem({
            test: row.test_name ?? row.id,
            message: "its page is gone, and it could not be switched off",
          });
          return false;
        }
        // A delisted test closes its open broken_url alerts in the same run.
        try {
          alertsClosed += await acknowledgeBrokenUrlAlertsFor(
            supabase,
            LOLA,
            row.test_name,
          );
        } catch (e) {
          console.error(
            `[${FUNCTION_NAME}] broken_url alert close failed:`,
            getErrorMessage(e),
          );
        }
        const log = await supabase.from("product_change_log").insert({
          provider_test_id: row.id,
          provider_id: LOLA,
          change_type: "delisted_auto",
          old_value: {
            is_active: true,
            test_name: row.test_name,
            price: row.price,
            url: row.url,
          },
          new_value: { is_active: false, reason },
          changed_by: FUNCTION_NAME,
          scrape_run_id: runId,
        });
        if (log.error)
          console.error(`[${FUNCTION_NAME}] change log write failed`);
        return true;
      },
    });
    for (const row of due.values())
      if (!compared.has(row.id))
        check.notCompared(asCompared(row), "its page was not read in this run");
  } catch (e) {
    console.error(`[${FUNCTION_NAME}] Lola run stopped:`, getErrorMessage(e));
    outcome.noSource(stopped ?? "the run stopped because of an error");
  }
  if (report) {
    if (report.error) outcome.noSource(report.error);
    for (let i = 0; i < report.matched; i++) outcome.read();
    const { deactivated, pending } = report.delisting;
    for (let i = 0; i < deactivated.length + pending.length; i++)
      outcome.gone();
    for (const page of report.without_price) {
      outcome.unpriced();
      review.add({
        kind: "listing",
        message: NO_PRICE,
        url: `https://lolahealth.com/products/${page.handle}`,
        test_id: page.id,
        ...(page.test_name ? { test_name: page.test_name } : {}),
      });
    }
    // The report names at most 50 pages. The count beside them is exact.
    for (const page of report.failed_pages)
      outcome.unread({
        test: nameOf.get(page.handle) ?? page.handle,
        message: page.reason,
      });
    for (const message of report.doubts) outcome.problem({ message });
    if (report.not_reached > 0)
      outcome.unread({
        message: `${report.not_reached} pages were not read in time. The next run starts with them.`,
      });
    for (const item of report.review_items) review.add(item);
  }
  const { status } = outcome;
  if (runId) {
    // The review items are stored once, beside the report.
    const { review_items: _items, ...summary } = report ?? { review_items: [] };
    const { error } = await supabase
      .from("scrape_runs")
      .update({
        status,
        finished_at: new Date().toISOString(),
        tests_seen:
          (report?.matched ?? 0) + (report?.new_products.added.length ?? 0),
        tests_new: report?.new_products.added.length ?? 0,
        tests_updated: writes ? (report?.updated ?? 0) : 0,
        tests_unchanged: writes
          ? (report?.unchanged ?? 0)
          : (report?.matched ?? 0),
        tests_deactivated: report?.delisting.deactivated.length ?? 0,
        errors: outcome.errors,
        metadata: {
          source: "lola-page-sync",
          dry_run: !writes,
          broken_url_alerts_closed: alertsClosed,
          ...outcome.metadata(),
          ...check.metadata(),
          ...review.metadata(),
          lola_page_sync: report
            ? summary
            : { error: outcome.errors[0]?.message },
        },
      })
      .eq("id", runId);
    if (error) console.error(`[${FUNCTION_NAME}] run log write failed`);
  }
  return { status, report };
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(
  withInvocationLog(FUNCTION_NAME, async (req: Request) => {
    const params = new URL(req.url).searchParams;
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const auth = await checkMhcSyncSecret(req, supabase, FUNCTION_NAME);
    const refused = syncRefusal(auth);
    if (refused) return refused;
    const provider = params.get("provider") ?? "";
    const dry = params.get("dry") === "1";
    if (provider !== LOLA) {
      const store = provider === CLINILABS ? STORES[CLINILABS] : undefined;
      if (!store) return json({ error: `unknown provider '${provider}'` }, 400);
      const { body, httpStatus } = await runStoreSync({
        db: supabase,
        providerId: provider,
        store,
        functionName: FUNCTION_NAME,
        userAgent: SYNC_USER_AGENT,
        page: null,
        dry,
      });
      return json(body, httpStatus);
    }

    // Lola has no feed. ?dry=1 reads the pages and writes nothing.
    const writes = LOLA_PAGE_SYNC_WRITES && !dry;
    const { data, error } = await supabase
      .from("scrape_runs")
      .insert({
        provider_id: LOLA,
        scraper_function: FUNCTION_NAME,
        status: "running",
        started_at: new Date().toISOString(),
        metadata: { source: "lola-page-sync", dry_run: !writes },
      })
      .select("id")
      .maybeSingle();
    if (error) console.error(`[${FUNCTION_NAME}] run log write failed`);
    const runId = (data as { id?: string } | null)?.id ?? null;
    const task = lolaPageSync(supabase, runId, writes);
    let finished: Awaited<typeof task> | null = null;
    // The sync outlasts the caller's timeout, so it finishes in the background.
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(task);
    else finished = await task;
    return json({
      ok: true,
      provider,
      mode: "page-sync",
      writes,
      run_id: runId,
      state: finished ? "finished" : "started",
      status: finished?.status,
    });
  }),
);
