import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { getErrorMessage } from "../_shared/errors.ts";
import {
  noProductsAlert,
  oneJobPerProvider,
  withoutOpenDuplicates,
  type AlertRow,
} from "./rules.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Threshold: trigger 'sudden_drop' alert when current count is <= (1 - DROP_PCT) * previous
const DROP_PCT = 0.25;
const NO_PRODUCTS_WINDOW_MS = 24 * 3600_000;

Deno.serve(
  withInvocationLog("scraper-health-check", async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Allow either the cron/service-role caller, or a signed-in admin from the
  // admin dashboard (the "Run health check" button sends a user JWT).
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7)
    : "";

  const supabase = createClient(supabaseUrl, supabaseKey);

  if (token !== supabaseKey) {
    const { data: userData } = await supabase.auth.getUser(token);
    const userId = userData?.user?.id;
    let isAdmin = false;
    if (userId) {
      const { data: roleRow } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "admin")
        .maybeSingle();
      isAdmin = !!roleRow;
    }
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  try {
    const { data: jobs, error: jobsErr } = await supabase
      .from("scraping_jobs")
      .select(
        "provider_id, status, expected_min_tests, last_test_count, last_scraped, error_message",
      );

    if (jobsErr) throw jobsErr;

    const alerts: AlertRow[] = [];

    // Each real provider is checked once: alias rows (randox-health,
    // goodbody, medichecks-firecrawl) fold into the provider they name.
    const providers = oneJobPerProvider(jobs ?? []);

    // Providers whose price sync saw at least one product in the last 24 hours.
    const { data: productiveRuns, error: runsErr } = await supabase
      .from("scrape_runs")
      .select("provider_id")
      .gt("tests_seen", 0)
      .gte(
        "started_at",
        new Date(Date.now() - NO_PRODUCTS_WINDOW_MS).toISOString(),
      )
      .limit(5000);
    if (runsErr) throw runsErr;
    const sawProducts = new Set(
      (productiveRuns ?? []).map((run) => run.provider_id as string),
    );

    for (const { providerId, job } of providers) {
      const { count, error: countErr } = await supabase
        .from("provider_tests")
        .select("id", { count: "exact", head: true })
        .eq("provider_id", providerId)
        .eq("is_active", true);

      if (countErr) {
        console.error(
          `Count query failed for ${providerId}: ${getErrorMessage(countErr)}`,
        );
        continue;
      }

      const current = count ?? 0;
      const previous = job.last_test_count;
      const floor = job.expected_min_tests;

      // Persist current count for next comparison
      await supabase
        .from("scraping_jobs")
        .update({
          last_test_count: current,
        })
        .eq("provider_id", job.provider_id);

      // Rule 1: hard floor breach
      if (typeof floor === "number" && current < floor) {
        alerts.push({
          provider_id: providerId,
          alert_type: "below_floor",
          severity: current === 0 ? "critical" : "warning",
          message: `${providerId}: only ${current} active tests (expected ≥ ${floor}).`,
          current_count: current,
          previous_count: previous,
          expected_min: floor,
        });
      }

      // Rule 2: no data at all
      if (current === 0) {
        alerts.push({
          provider_id: providerId,
          alert_type: "no_data",
          severity: "critical",
          message: `${providerId}: zero active tests in catalogue.`,
          current_count: 0,
          previous_count: previous,
          expected_min: floor,
        });
      }

      // Rule 3: sudden drop vs previous run
      if (
        typeof previous === "number" &&
        previous > 5 &&
        current <= Math.floor(previous * (1 - DROP_PCT))
      ) {
        const pct = Math.round(((previous - current) / previous) * 100);
        alerts.push({
          provider_id: providerId,
          alert_type: "sudden_drop",
          severity: pct >= 50 ? "critical" : "warning",
          message: `${providerId}: dropped ${pct}% (was ${previous}, now ${current}).`,
          current_count: current,
          previous_count: previous,
          expected_min: floor,
        });
      }

      // Rule 5: no price sync run saw a product in the last 24 hours.
      if (!sawProducts.has(providerId))
        alerts.push(
          noProductsAlert(
            providerId,
            current,
            previous ?? null,
            typeof floor === "number" ? floor : null,
          ),
        );

      // Rule 4: scrape failed
      if (job.status === "failed") {
        alerts.push({
          provider_id: providerId,
          alert_type: "scrape_failed",
          severity: "critical",
          message: `${providerId}: last scrape failed — ${job.error_message ?? "unknown error"}`,
          current_count: current,
          previous_count: previous,
          expected_min: floor,
        });
      }
    }

    // Dedupe against every unacknowledged alert of the same provider and
    // type, whatever its age. One open alert per problem is enough.
    const { data: openAlerts, error: openErr } = await supabase
      .from("scraper_alerts")
      .select("provider_id, alert_type")
      .eq("acknowledged", false)
      .in("alert_type", [
        "below_floor",
        "sudden_drop",
        "scrape_failed",
        "no_data",
      ])
      .limit(10000);
    if (openErr) throw openErr;
    const fresh = withoutOpenDuplicates(alerts, openAlerts ?? []);

    let inserted = 0;
    for (const alert of fresh) {
      const { error: insErr } = await supabase
        .from("scraper_alerts")
        .insert(alert);
      if (insErr) {
        console.error(
          `Failed to insert alert for ${alert.provider_id}: ${getErrorMessage(insErr)}`,
        );
      } else {
        inserted++;
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        providers_checked: providers.length,
        alerts_raised: alerts.length,
        alerts_inserted: inserted,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("scraper-health-check error:", getErrorMessage(error));
    return new Response(
      JSON.stringify({ success: false, error: "Internal server error" }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      },
    );
  }
  }),
);
