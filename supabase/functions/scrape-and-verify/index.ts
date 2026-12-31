// scrape-and-verify
// Checks that the provider's page for every listed test still exists, and
// stores the answer in url_verified and url_verified_at. A listed test whose
// url_verified is false loses its booking button (canBookDirect).
//
// It does NOT read prices or add tests: the mhc-* syncs do that.
//
// Each provider has its own small pool of workers with a pause between
// requests, so no site gets more than a few at a time. On HTTP 429 a link is
// tried once more after the Retry-After delay.
//
// Only HTTP 404, 410 and a redirect away from the product count as broken.
// Server errors, bot blocks, timeouts and network errors are no answer: no
// alert, and the stored result and its date stay as they were. When most of a
// provider's links look broken at once, none is marked (run-result.ts).
//
// Called by the cron job url-verification-daily at 05:15 UTC, and by an admin
// with two-step sign-in from Crux Control. It answers 202 at once and works on
// in the background for about three minutes. The result is the scrape_run_log
// row with the returned run_id: completed, partial or failed, and in
// details.problem a sentence naming each provider that could not be checked.
// Optional ?provider=<provider_id> checks one provider only.
import { withAdminCors } from "../_shared/admin-cors.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  checkUrl,
  REQUEST_HEADERS,
  retryAfterMs,
  sleep,
  TIMEOUT_MS,
  type CheckResult,
} from "./check-url.ts";
import {
  shopifyStore,
  readShopifyCatalogue,
  catalogueOutcome,
  type ShopifyCatalogue,
} from "./shopify-catalogue.ts";
import { recordedRun } from "../_shared/admin-activity.ts";
import { signedInAdmin } from "../_shared/admin-access.ts";
import { internalErrorResponse } from "../_shared/errors.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import { acknowledgeAlertsForWorkingLinks } from "../_shared/scrape/broken-url-alerts.ts";
import {
  CHECK_START_BUDGET_MS,
  oldestFirst,
  runBudgetedPool,
} from "./run-budget.ts";
import {
  emptyResult,
  type ProviderResult,
  runDetails,
  tooManyBroken,
} from "./run-result.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

declare const EdgeRuntime: { waitUntil: (task: Promise<unknown>) => void };

const PROVIDER_CONCURRENCY = 3;
const STAGGER_START_MS = 150;
const STAGGER_MAX_MS = 4000;
/** Longer than any run can last. An older row left at "running" was cut off. */
const RUN_LIMIT_MS = 7 * 60_000;

interface ProviderPoolConfig {
  concurrency?: number;
  /** Initial stagger between request starts for this provider (ms). */
  staggerStartMs?: number;
}

// Lola Health limits requests strictly: one at a time, 1.5 seconds apart, as
// its price sync does. Its 95 links take about two and a half minutes.
const PROVIDER_CONFIG: Record<string, ProviderPoolConfig> = {
  "lola-health": { concurrency: 1, staggerStartMs: 1500 },
};

const NOT_SAVED = "Some results could not be saved.";

interface TestRow {
  id: string;
  provider_id: string;
  test_name: string | null;
  url: string | null;
  url_verified_at: string | null;
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status });

async function fetchCataloguePage(url: string) {
  const options = () => ({
    headers: REQUEST_HEADERS,
    redirect: "follow" as const,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let response = await fetch(url, options());
  const hit429 = response.status === 429;
  if (hit429) {
    await sleep(retryAfterMs(response.headers));
    response = await fetch(url, options());
  }
  return { response, hit429 };
}

/** The Shopify catalogue answers for a link when it can, else the page does. */
async function checkRow(
  row: TestRow & { url: string },
  catalogue: ShopifyCatalogue | undefined,
): Promise<CheckResult> {
  const store = shopifyStore(row.provider_id, row.url);
  // An empty catalogue is not evidence: fall through to the page itself.
  if (!store || !catalogue || catalogue.empty) return await checkUrl(row.url);
  const outcome = catalogueOutcome(row.url, store, catalogue);
  return {
    ok: outcome === "ok",
    inconclusive: outcome === "inconclusive",
    rateLimited: outcome === "inconclusive" && catalogue.rateLimited,
    issue:
      outcome === "broken"
        ? "handle absent from complete Shopify catalogue"
        : "incomplete Shopify catalogue",
  };
}

export async function runVerification(
  supabase: SupabaseClient,
  runId: string,
  providerFilter: string | null,
  deadline: number,
) {
  const summary: Record<string, ProviderResult> = {};
  const errors: string[] = [];
  const working: Array<{ provider_id: string; test_name: string | null }> = [];
  let stopped = false;

  const saveResult = async (row: TestRow, ok: boolean): Promise<void> => {
    const { error } = await supabase
      .from("provider_tests")
      .update({ url_verified: ok, url_verified_at: new Date().toISOString() })
      .eq("id", row.id)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) errors.push(NOT_SAVED);
  };

  // One open alert per broken link: an unacknowledged alert with the same
  // provider and message is enough.
  const raiseAlert = async (row: TestRow, issue: string): Promise<void> => {
    const message = `URL check failed (${issue}) for ${row.test_name ?? row.id}`;
    const { data: open, error: openError } = await supabase
      .from("scraper_alerts")
      .select("id")
      .eq("provider_id", row.provider_id)
      .eq("alert_type", "broken_url")
      .eq("acknowledged", false)
      .eq("message", message)
      .limit(1)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (openError) return void errors.push(NOT_SAVED);
    if (open && open.length > 0) return;
    const { error } = await supabase
      .from("scraper_alerts")
      .insert({
        provider_id: row.provider_id,
        alert_type: "broken_url",
        severity: "warning",
        message,
      })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) errors.push(NOT_SAVED);
  };

  const checkProvider = async (
    providerId: string,
    rows: TestRow[],
  ): Promise<void> => {
    const config = PROVIDER_CONFIG[providerId] ?? {};
    const staggerStartMs = config.staggerStartMs ?? STAGGER_START_MS;
    const result = emptyResult(rows.length);
    summary[providerId] = result;

    const store = rows
      .map((row) => shopifyStore(providerId, row.url))
      .find((value) => value !== null);
    let catalogue: ShopifyCatalogue | undefined;
    if (store) {
      catalogue = await readShopifyCatalogue(store, {
        deadline,
        staggerStartMs,
        staggerMaxMs: STAGGER_MAX_MS,
        now: Date.now,
        sleep,
        fetchPage: fetchCataloguePage,
      });
      if (!catalogue.empty)
        result.method = rows.every((row) => shopifyStore(providerId, row.url))
          ? "shopify_catalogue"
          : "mixed";
    }

    const broken: Array<{ row: TestRow; issue: string }> = [];
    await runBudgetedPool(rows, {
      concurrency: config.concurrency ?? PROVIDER_CONCURRENCY,
      staggerStartMs,
      staggerMaxMs: STAGGER_MAX_MS,
      deadline,
      now: Date.now,
      sleep,
      process: async (row) => {
        if (!row.url) return { hit429: false };
        const check = await checkRow({ ...row, url: row.url }, catalogue);
        result.notReached--;
        if (check.rateLimited) result.rateLimited++;
        else if (check.inconclusive) result.inconclusive++;
        else if (check.ok) {
          result.ok++;
          working.push(row);
          await saveResult(row, true);
        } else {
          result.broken++;
          broken.push({ row, issue: check.issue ?? "unknown error" });
        }
        return { hit429: check.hit429 ?? false };
      },
    });

    if (tooManyBroken(result.broken, result.ok + result.broken)) {
      result.note = `${result.broken} looked broken at once, so none was marked. The site may have moved`;
      result.inconclusive += result.broken;
      result.broken = 0;
      return;
    }
    for (const { row, issue } of broken) {
      await raiseAlert(row, issue);
      await saveResult(row, false);
    }
  };

  try {
    // Oldest check first, so a link missed yesterday is first today.
    const byProvider = new Map<string, TestRow[]>();
    const rows: TestRow[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      let q = supabase
        .from("provider_tests")
        .select("id, provider_id, test_name, url, url_verified_at")
        .eq("is_active", true)
        .not("url", "is", null)
        .order("url_verified_at", { ascending: true, nullsFirst: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);
      if (providerFilter) q = q.eq("provider_id", providerFilter);
      const { data, error } = await q.abortSignal(
        AbortSignal.timeout(TIMEOUT_MS),
      );
      if (error) throw new Error("discovery");
      rows.push(...((data ?? []) as TestRow[]));
      if (!data || data.length < pageSize) break;
    }
    for (const row of oldestFirst(rows)) {
      const group = byProvider.get(row.provider_id);
      if (group) group.push(row);
      else byProvider.set(row.provider_id, [row]);
    }
    const settled = await Promise.allSettled(
      Array.from(byProvider, ([providerId, providerRows]) =>
        checkProvider(providerId, providerRows),
      ),
    );
    if (settled.some((result) => result.status === "rejected"))
      errors.push("The check of one provider stopped with an error.");
    if (!(await acknowledgeAlertsForWorkingLinks(supabase, working)))
      errors.push(NOT_SAVED);
  } catch {
    stopped = true;
    errors.push("The list of tests could not be read.");
  } finally {
    const details = runDetails(summary, errors, stopped);
    const { error } = await supabase
      .from("scrape_run_log")
      .update({
        completed_at: new Date().toISOString(),
        status: details.status,
        providers_run: Object.keys(summary).length,
        verification_failures: details.broken,
        details: { ...details, scope: providerFilter ?? "all", summary },
      })
      .eq("id", runId)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) console.error("[scrape-and-verify] run log finalisation failed");
  }
}

/** Starts one run in the background, or names the one at work. */
async function startRun(
  supabaseUrl: string,
  serviceKey: string,
  providerFilter: string | null,
): Promise<Response> {
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });
  const deadline = Date.now() + CHECK_START_BUDGET_MS;
  try {
    const { data: running, error: runningError } = await supabase
      .from("scrape_run_log")
      .select("id")
      .eq("trigger_source", "url-verification")
      .eq("status", "running")
      .gte("started_at", new Date(Date.now() - RUN_LIMIT_MS).toISOString())
      .order("started_at", { ascending: false })
      .limit(1)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (runningError) throw new Error("Unable to read earlier runs");
    const current: unknown = running?.[0]?.id;
    if (typeof current === "string")
      return json(
        { started: true, already_running: true, run_id: current },
        202,
      );

    const { data: runRow, error } = await supabase
      .from("scrape_run_log")
      .insert({
        status: "running",
        trigger_source: "url-verification",
        started_at: new Date().toISOString(),
        details: { scope: providerFilter ?? "all" },
      })
      .select("id")
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
      .single();
    const runId: unknown = runRow?.id;
    if (error || typeof runId !== "string")
      throw new Error("Unable to start verification run");
    EdgeRuntime.waitUntil(
      runVerification(supabase, runId, providerFilter, deadline).catch(() => {
        console.error(
          "[scrape-and-verify] background run log finalisation failed",
        );
      }),
    );
    return json({ started: true, already_running: false, run_id: runId }, 202);
  } catch (error) {
    return internalErrorResponse("scrape-and-verify start", error, {});
  }
}

Deno.serve(
  withAdminCors(
    withInvocationLog("scrape-and-verify", async (req) => {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!supabaseUrl || !serviceKey)
        return json({ error: "The link check is not configured." }, 503);

      const authHeader = req.headers.get("Authorization") ?? "";
      let adminId: string | null = null;
      if (
        !(await isServiceRoleCaller(
          authHeader,
          serviceKey,
          authAdminProbe(supabaseUrl),
        ))
      ) {
        const caller = await signedInAdmin(authHeader);
        if ("error" in caller)
          return json({ error: caller.error }, caller.status);
        adminId = caller.userId;
      }
      if (typeof EdgeRuntime === "undefined")
        return json({ error: "The link check cannot run here." }, 503);

      const providerFilter = new URL(req.url).searchParams.get("provider");
      if (providerFilter !== null && !/^[a-z0-9-]{1,60}$/.test(providerFilter))
        return json({ error: "provider is not a provider id" }, 400);

      return await recordedRun("link_check_started", adminId, () =>
        startRun(supabaseUrl, serviceKey, providerFilter),
      );
    }),
  ),
);
