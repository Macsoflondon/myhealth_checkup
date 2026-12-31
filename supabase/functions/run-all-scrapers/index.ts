/* eslint-disable @typescript-eslint/no-explicit-any -- TODO: type properly; inherited from upstream merge 2026-07-10 */
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";
import {
  BRAND_SENDER_NAME,
  sendEmail,
  SUPPORT_ADDRESS,
} from "../_shared/email.ts";
import { getErrorMessage } from "../_shared/errors.ts";
import { legacyGate } from "../_shared/legacy-gate.ts";

/** How long one of our own functions may work: the platform ends it then. */
const FUNCTION_TIMEOUT_MS = 150_000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// `apify: true` providers are dispatched asynchronously to an Apify actor and
// ingested later by the `apify-ingest` webhook. Their bespoke edge functions
// remain in the repo as a fallback but are no longer referenced here.
const SCRAPERS = [
  { id: "lola-health", functionName: "lola-health-scraper" },
  // Medichecks runs through the batched, background Firecrawl scraper. The
  // Apify path only *updates* rows that already exist (applyProviderRows does
  // exact matching), so it cannot rebuild a purged catalogue.
  { id: "medichecks", functionName: "medichecks-firecrawl" },
  { id: "goodbody-clinic", functionName: "goodbody-scraper" },
  { id: "randox", functionName: "randox-scraper" },
  { id: "london-medical-laboratory", functionName: "scrape-london-lab" },
  { id: "clinilabs", functionName: "apify-scrape-provider", apify: true },
  {
    id: "medical-diagnosis",
    functionName: "apify-scrape-provider",
    apify: true,
  },
  { id: "london-health-company", functionName: "london-health-scraper" },
] as { id: string; functionName: string; apify?: boolean }[];

interface ScraperResult {
  provider: string;
  success: boolean;
  message: string;
  dispatched?: boolean;
}

interface RunAllScrapersBody {
  providerIds?: string[];
  providerId?: string;
  scheduled?: boolean;
}

async function sendSlackNotification(text: string, blocks?: unknown) {
  const url = Deno.env.get("SLACK_WEBHOOK_URL");
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(blocks ? { text, blocks } : { text }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    console.error("Slack notify error:", getErrorMessage(err));
  }
}

async function recordFailureAlerts(
  supabase: any,
  failed: ScraperResult[],
): Promise<void> {
  if (failed.length === 0) return;

  // Look back 24h for repeated-failure detection
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: recent } = await supabase
    .from("scraper_alerts")
    .select("provider_id, created_at")
    .eq("alert_type", "scrape_failed")
    .gte("created_at", since);

  const priorCounts = new Map<string, number>();
  for (const row of recent ?? []) {
    priorCounts.set(
      row.provider_id,
      (priorCounts.get(row.provider_id) ?? 0) + 1,
    );
  }

  const rows = failed.map((f) => {
    const prior = priorCounts.get(f.provider) ?? 0;
    const isRepeated = prior >= 1;
    return {
      provider_id: f.provider,
      alert_type: "scrape_failed" as const,
      severity: isRepeated ? "critical" : "warning",
      message: isRepeated
        ? `Repeated failure (${prior + 1} in last 24h): ${f.message}`.slice(
            0,
            1000,
          )
        : `Scraper failed: ${f.message}`.slice(0, 1000),
      current_count: prior + 1,
      previous_count: prior,
    };
  });

  const { error } = await supabase.from("scraper_alerts").insert(rows);
  if (error) console.error("Failed to insert scraper_alerts:", error.message);
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendAdminNotification(
  supabase: SupabaseClient,
  subject: string,
  htmlContent: string,
) {
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) {
    console.log("RESEND_API_KEY not configured, skipping email notification");
    return;
  }

  try {
    // Get admin user emails
    const { data: adminRoles, error: rolesError } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");

    if (rolesError || !adminRoles?.length) {
      console.log("No admin users found or error fetching:", rolesError);
      return;
    }

    // Get admin emails from auth.users
    const adminUserIds = adminRoles.map((r: { user_id: string }) => r.user_id);
    const { data: authData } = await supabase.auth.admin.listUsers();

    const adminEmails =
      authData?.users
        ?.filter((u: { id: string }) => adminUserIds.includes(u.id))
        ?.map((u: { email?: string | null }) => u.email)
        ?.filter((email): email is string => Boolean(email)) || [];

    if (adminEmails.length === 0) {
      console.log("No admin emails found");
      return;
    }

    console.log(`Sending notification to ${adminEmails.length} admin(s)`);

    const result = await sendEmail(
      { to: adminEmails, subject, html: htmlContent },
      {
        apiKey: resendApiKey,
        from: SUPPORT_ADDRESS,
        fromName: BRAND_SENDER_NAME,
      },
    );

    if (result.error) console.error("Error sending email:", result.error);
    if (result.outcome === "sent")
      console.log(
        `Admin notification sent to ${result.accepted} of ${adminEmails.length}`,
      );
  } catch (error) {
    console.error("Error in sendAdminNotification:", getErrorMessage(error));
  }
}

function generateEmailHtml(
  results: ScraperResult[],
  allSuccess: boolean,
): string {
  const successCount = results.filter((r) => r.success).length;
  const failedResults = results.filter((r) => !r.success);

  const statusColor = allSuccess ? "#22c0d4" : "#e70d69";
  const statusText = allSuccess
    ? "All Scrapers Completed Successfully"
    : "Some Scrapers Failed";

  const resultsHtml = results
    .map(
      (r) => `
    <tr>
      <td style="padding: 8px 12px; border-bottom: 1px solid #eee;">${escapeHtml(r.provider)}</td>
      <td style="padding: 8px 12px; border-bottom: 1px solid #eee;">
        <span style="color: ${r.success ? "#22c0d4" : "#e70d69"}; font-weight: 600;">
          ${r.success ? (r.dispatched ? "→ Dispatched" : "✓ Success") : "✗ Failed"}
        </span>
      </td>
      <td style="padding: 8px 12px; border-bottom: 1px solid #eee; font-size: 12px; color: #666;">
        ${escapeHtml(r.message)}
      </td>
    </tr>
  `,
    )
    .join("");

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: 'Montserrat', Arial, sans-serif; background-color: #f5f5f5; margin: 0; padding: 20px;">
      <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
        <div style="background: #081129; padding: 24px; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px;">YourHealth Checkup</h1>
          <p style="color: #22c0d4; margin: 8px 0 0 0; font-size: 14px;">Scraper Status Report</p>
        </div>
        
        <div style="padding: 24px;">
          <div style="background: ${statusColor}15; border-left: 4px solid ${statusColor}; padding: 16px; margin-bottom: 24px;">
            <h2 style="margin: 0; color: ${statusColor}; font-size: 18px;">${statusText}</h2>
            <p style="margin: 8px 0 0 0; color: #333;">${successCount} of ${results.length} scrapers completed successfully</p>
          </div>
          
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <thead>
              <tr style="background: #f8f9fa;">
                <th style="padding: 12px; text-align: left; border-bottom: 2px solid #e70d69;">Provider</th>
                <th style="padding: 12px; text-align: left; border-bottom: 2px solid #e70d69;">Status</th>
                <th style="padding: 12px; text-align: left; border-bottom: 2px solid #e70d69;">Details</th>
              </tr>
            </thead>
            <tbody>
              ${resultsHtml}
            </tbody>
          </table>
          
          ${
            failedResults.length > 0
              ? `
            <div style="margin-top: 24px; padding: 16px; background: #fff5f5; border-radius: 4px;">
              <h3 style="margin: 0 0 8px 0; color: #e70d69; font-size: 14px;">⚠️ Failed Scrapers Require Attention</h3>
              <p style="margin: 0; font-size: 13px; color: #666;">
                Please check the edge function logs for more details on the failures.
              </p>
            </div>
          `
              : ""
          }
          
          <p style="margin-top: 24px; font-size: 12px; color: #999; text-align: center;">
            Run at: ${new Date().toLocaleString("en-GB", { timeZone: "Europe/London" })} (UK time)
          </p>
        </div>
        
        <div style="background: #f8f9fa; padding: 16px; text-align: center; font-size: 12px; color: #666;">
          <p style="margin: 0;">YourHealth Checkup Admin Notification</p>
        </div>
      </div>
    </body>
    </html>
  `;
}

// Detect Supabase Edge Runtime (Deno Deploy) waitUntil API. Falls back to a
// no-op shim in local/dev so the function still runs synchronously there.
declare const EdgeRuntime:
  { waitUntil: (p: Promise<unknown>) => void } | undefined;
const waitUntil = (p: Promise<unknown>): void => {
  try {
    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
      EdgeRuntime.waitUntil(p);
      return;
    }
  } catch {
    // ignore — fall through to await-less detach
  }
  // Best-effort detach: attach a catch so unhandled rejections don't crash the isolate.
  p.catch((err) =>
    console.error(
      "[run-all-scrapers] background task error:",
      getErrorMessage(err),
    ),
  );
};

async function runBatch(
  runId: string,
  scrapersToRun: typeof SCRAPERS,
): Promise<void> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  console.log(
    `[${new Date().toISOString()}] [${runId}] Starting scraping run for ${scrapersToRun.length} provider(s)`,
  );

  // Bounded concurrency: run scrapers in parallel batches to cut wall time
  // from ~3-5 min (sequential + 2s sleeps) to ~60-90 s without overwhelming
  // upstream providers. Each scraper is independent.
  const CONCURRENCY = 3;
  const results: ScraperResult[] = [];

  async function runScraper(
    scraper: (typeof SCRAPERS)[number],
  ): Promise<ScraperResult> {
    const verb = scraper.apify ? "Dispatching" : "Running";
    console.log(
      `[${new Date().toISOString()}] [${runId}] ${verb} ${scraper.id} scraper...`,
    );
    try {
      const response = await fetch(
        `${supabaseUrl}/functions/v1/${scraper.functionName}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${supabaseServiceKey}`,
          },
          body: JSON.stringify(
            scraper.apify ? { provider_id: scraper.id } : { replace: true },
          ),
          signal: AbortSignal.timeout(FUNCTION_TIMEOUT_MS),
        },
      );

      if (!response.ok) {
        console.error(
          `[${runId}] ${scraper.id} answered:`,
          (await response.text()).slice(0, 500),
        );
        return {
          provider: scraper.id,
          success: false,
          message: `The price function answered with an error (HTTP ${response.status}).`,
        };
      }

      const data = await response.json();
      console.log(
        `[${new Date().toISOString()}] [${runId}] ${scraper.id} ${scraper.apify ? "dispatched" : "completed"}: ${JSON.stringify(data)}`,
      );
      // Apify runs finish asynchronously — report dispatch, never completion.
      return {
        provider: scraper.id,
        success: true,
        dispatched: scraper.apify === true,
        message: scraper.apify
          ? `Dispatched to Apify (run ${data.run_id ?? "unknown"}); results ingested via webhook`
          : data.message || "Completed successfully",
      };
    } catch (error) {
      console.error(
        `[${new Date().toISOString()}] [${runId}] ${scraper.id} failed:`,
        getErrorMessage(error),
      );
      return {
        provider: scraper.id,
        success: false,
        message: "The price function gave no answer that could be read.",
      };
    }
  }

  try {
    for (let i = 0; i < scrapersToRun.length; i += CONCURRENCY) {
      const batch = scrapersToRun.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(batch.map(runScraper));
      results.push(...batchResults);
    }

    const successCount = results.filter((r) => r.success).length;
    const failedResults = results.filter((r) => !r.success);
    const allSuccess = successCount === scrapersToRun.length;
    const summary = `Completed ${successCount}/${scrapersToRun.length} scrapers successfully`;

    console.log(`[${new Date().toISOString()}] [${runId}] ${summary}`);

    // Chain popular-tests refresh + sanitise so homepage rankings track the
    // freshly scraped catalogue, not stale pinned rows.
    try {
      console.log(`[${runId}] Chaining scrape-popular-tests...`);
      const popRes = await fetch(
        `${supabaseUrl}/functions/v1/scrape-popular-tests`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${supabaseServiceKey}`,
          },
          body: JSON.stringify({}),
          signal: AbortSignal.timeout(FUNCTION_TIMEOUT_MS),
        },
      );
      console.log(`[${runId}] scrape-popular-tests status: ${popRes.status}`);
    } catch (e) {
      console.error(
        `[${runId}] scrape-popular-tests failed:`,
        getErrorMessage(e),
      );
    }
    try {
      await supabase.rpc("sanitize_popular_provider_tests");
      console.log(`[${runId}] sanitize_popular_provider_tests OK`);
    } catch (e) {
      console.error(
        `[${runId}] sanitize_popular_provider_tests failed:`,
        getErrorMessage(e),
      );
    }

    // Taxonomy mapping audit — flag any new/changed product that escaped
    // category classification, and persist warnings for the admin dashboard.
    try {
      console.log(`[${runId}] Running audit-provider-taxonomy...`);
      const auditRes = await fetch(
        `${supabaseUrl}/functions/v1/audit-provider-taxonomy`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${supabaseServiceKey}`,
          },
          body: JSON.stringify({}),
          signal: AbortSignal.timeout(FUNCTION_TIMEOUT_MS),
        },
      );
      const auditBody = await auditRes.json().catch(() => ({}));
      console.log(
        `[${runId}] taxonomy audit status=${auditRes.status} body=${JSON.stringify(auditBody?.totals ?? auditBody)}`,
      );
    } catch (e) {
      console.error(
        `[${runId}] audit-provider-taxonomy failed:`,
        getErrorMessage(e),
      );
    }

    // Persist dashboard alerts for any failures (warning, or critical if repeated)
    await recordFailureAlerts(supabase, failedResults);

    const emailSubject = allSuccess
      ? `✓ Scraper Run Complete: ${successCount}/${scrapersToRun.length} succeeded`
      : `⚠️ Scraper Run: ${scrapersToRun.length - successCount} failed`;

    if (!allSuccess) {
      await sendSlackNotification(
        `:rotating_light: ${emailSubject}\n` +
          failedResults
            .map((r) => `• *${r.provider}*: ${r.message}`)
            .join("\n"),
      );
    }

    await sendAdminNotification(
      supabase,
      emailSubject,
      generateEmailHtml(results, allSuccess),
    );
  } catch (err) {
    console.error(
      `[${new Date().toISOString()}] [${runId}] Batch run crashed:`,
      getErrorMessage(err),
    );
  }
}

Deno.serve(async (req) => {
  const switchedOff = legacyGate();
  if (switchedOff) return switchedOff;

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const body: RunAllScrapersBody =
    req.method === "POST" ? await req.json().catch(() => ({})) : {};

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  // Accept either dedicated cron secret or the workspace "Automations"/vault
  // "automations_apikey" used by pg_cron via call_edge_with_automations.
  const cronSecret = Deno.env.get("SCRAPER_CRON_SECRET") ?? "";
  const automationsEnv = Deno.env.get("Automations") ?? "";
  const presentedToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length)
    : "";
  // Cron callers also surface the secret on dedicated headers because the
  // gateway requires Authorization to be a valid JWT before our code runs.
  const cronHeader =
    req.headers.get("x-cron-secret") ??
    req.headers.get("x-cron-key") ??
    req.headers.get("x-automation-key") ??
    "";

  const isServiceRole = serviceKey.length > 0 && presentedToken === serviceKey;

  let isScheduledRun = false;
  if (body.scheduled) {
    const candidates = [presentedToken, cronHeader].filter((t) => t.length > 0);
    if (candidates.some((t) => cronSecret.length > 0 && t === cronSecret))
      isScheduledRun = true;
    else if (
      candidates.some((t) => automationsEnv.length > 0 && t === automationsEnv)
    )
      isScheduledRun = true;
    else if (candidates.length > 0) {
      try {
        const admin = createClient(supabaseUrl, serviceKey);
        const { data } = await admin
          .schema("vault" as never)
          .from("decrypted_secrets" as never)
          .select("decrypted_secret")
          .eq("name", "automations_apikey")
          .maybeSingle();
        const vaultKey =
          (data as { decrypted_secret?: string } | null)?.decrypted_secret ??
          "";
        if (vaultKey.length > 0 && candidates.some((t) => t === vaultKey))
          isScheduledRun = true;
      } catch (e) {
        console.error(
          "[run-all-scrapers] vault verify failed:",
          getErrorMessage(e),
        );
      }
    }
  }

  let isAdminUser = false;
  if (!isServiceRole && !isScheduledRun) {
    if (!authHeader || !supabaseUrl || !anonKey) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser();

    if (userErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: hasAdminRole, error: roleErr } = await userClient.rpc(
      "has_role",
      {
        _user_id: user.id,
        _role: "admin",
      },
    );

    if (roleErr || !hasAdminRole) {
      return new Response(JSON.stringify({ error: "Admin only" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    isAdminUser = true;
  }

  const requestedProviderIds = [
    body.providerId,
    ...(body.providerIds ?? []),
  ].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  const scrapersToRun =
    requestedProviderIds.length > 0
      ? SCRAPERS.filter((scraper) => requestedProviderIds.includes(scraper.id))
      : SCRAPERS;

  if (requestedProviderIds.length > 0 && scrapersToRun.length === 0) {
    return new Response(
      JSON.stringify({ error: "No matching providers found" }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const runId = crypto.randomUUID().slice(0, 8);
  const startedAt = new Date().toISOString();

  // Fire-and-forget: detach the batch from the request so HTTP timeouts,
  // client disconnects, or cron invoker cancellations cannot abort it.
  waitUntil(runBatch(runId, scrapersToRun));

  return new Response(
    JSON.stringify({
      success: true,
      message: `Scraper batch dispatched (${scrapersToRun.length} provider${scrapersToRun.length === 1 ? "" : "s"}). Running in background.`,
      runId,
      providers: scrapersToRun.map((s) => s.id),
      startedAt,
      mode: isServiceRole
        ? "service"
        : isScheduledRun
          ? "scheduled"
          : isAdminUser
            ? "admin"
            : "unknown",
    }),
    {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 202,
    },
  );
});
