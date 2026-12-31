import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { allRows } from "../_shared/all-rows.ts";
import { getErrorMessage } from "../_shared/errors.ts";
import {
  countAlerts,
  nameFor,
  oneJobPerProvider,
  sortAlerts,
  type OpenAlert,
  type AlertRow,
} from "./rules.ts";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";

const NO_PRODUCTS_WINDOW_MS = 24 * 3600_000;

Deno.serve(
  withAdminCors(
    withInvocationLog("scraper-health-check", async (req) => {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

      // Scheduled and server calls send the service key. Anyone else must be an
      // active admin with two-step sign-in.
      const authHeader = req.headers.get("Authorization") ?? "";
      if (
        !(await isServiceRoleCaller(
          authHeader,
          supabaseKey,
          authAdminProbe(supabaseUrl),
        ))
      ) {
        const refusal = await verifyAdminCaller(authHeader);
        if (refusal)
          return new Response(JSON.stringify({ error: refusal.error }), {
            status: refusal.status,
            headers: { "Content-Type": "application/json" },
          });
      }

      const supabase = createClient(supabaseUrl, supabaseKey);

      try {
        const { data: jobs, error: jobsErr } = await supabase
          .from("scraping_jobs")
          .select("provider_id, expected_min_tests, last_test_count");

        if (jobsErr) throw jobsErr;

        const alerts: AlertRow[] = [];
        const counted: {
          providerId: string;
          jobId: string;
          current: number;
        }[] = [];
        /** Checks that could not be done or stored: the run then answers 500. */
        let notDone = 0;

        // Each real provider is checked once: alias rows (randox-health,
        // goodbody, medichecks-firecrawl) fold into the provider they name.
        const providers = oneJobPerProvider(jobs ?? []);

        // The name each provider's record holds, as the site shows it. A name we
        // cannot read never holds an alert back.
        const { data: records, error: recordsError } = await supabase
          .from("provider_metadata")
          .select("slug, provider_name");
        if (recordsError)
          console.error(
            `Provider names could not be read: ${getErrorMessage(recordsError)}`,
          );
        const names = new Map(
          (
            (records ?? []) as Array<{
              slug: string | null;
              provider_name: string | null;
            }>
          ).flatMap(({ slug, provider_name }) =>
            slug && provider_name ? [[slug, provider_name] as const] : [],
          ),
        );

        // Providers whose price sync saw at least one product in the last 24 hours.
        const since = new Date(
          Date.now() - NO_PRODUCTS_WINDOW_MS,
        ).toISOString();
        const productiveRuns = await allRows<{ provider_id: string }>(
          (from, to) =>
            supabase
              .from("scrape_runs")
              .select("provider_id")
              .gt("tests_seen", 0)
              .gte("started_at", since)
              .order("id")
              .range(from, to),
        );
        const sawProducts = new Set(
          productiveRuns.map((run) => run.provider_id),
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
            notDone++;
            continue;
          }

          const current = count ?? 0;
          const previous = job.last_test_count;
          const floor = job.expected_min_tests;

          counted.push({ providerId, jobId: job.provider_id, current });

          alerts.push(
            ...countAlerts({
              providerId,
              name: nameFor(providerId, names),
              current,
              previous: previous ?? null,
              floor: typeof floor === "number" ? floor : null,
              sawProducts: sawProducts.has(providerId),
            }),
          );
        }

        // One open alert per problem is enough, whatever its age. A repeat brings
        // that alert up to date, so an old one never hides a new drop.
        const openAlerts = await allRows<OpenAlert>((from, to) =>
          supabase
            .from("scraper_alerts")
            .select("id, provider_id, alert_type")
            .eq("acknowledged", false)
            .in("alert_type", [
              "below_floor",
              "sudden_drop",
              "scrape_failed",
              "no_data",
            ])
            .order("id")
            .range(from, to),
        );
        const { fresh, repeats } = sortAlerts(alerts, openAlerts);

        const notStored = new Set<string>();
        const stored = (alert: AlertRow, error: unknown) => {
          if (!error) return true;
          console.error(
            `Failed to store alert for ${alert.provider_id}: ${getErrorMessage(error)}`,
          );
          notDone++;
          notStored.add(alert.provider_id);
          return false;
        };
        let inserted = 0;
        for (const alert of fresh) {
          const { error } = await supabase.from("scraper_alerts").insert(alert);
          if (stored(alert, error)) inserted++;
        }
        let updated = 0;
        for (const { id, alert } of repeats) {
          const { error } = await supabase
            .from("scraper_alerts")
            .update({
              severity: alert.severity,
              message: alert.message,
              current_count: alert.current_count,
              previous_count: alert.previous_count,
              expected_min: alert.expected_min,
            })
            .eq("id", id);
          if (stored(alert, error)) updated++;
        }

        // The count the next run compares with. It moves on only when this run's
        // alerts are stored: written first, a drop whose alert failed was lost.
        for (const { providerId, jobId, current } of counted) {
          if (notStored.has(providerId)) continue;
          const { error } = await supabase
            .from("scraping_jobs")
            .update({ last_test_count: current })
            .eq("provider_id", jobId);
          if (error) {
            console.error(
              `Count not saved for ${providerId}: ${getErrorMessage(error)}`,
            );
            notDone++;
          }
        }

        return new Response(
          JSON.stringify({
            success: notDone === 0,
            ...(notDone > 0
              ? {
                  error: `${notDone} provider check${notDone === 1 ? "" : "s"} could not be done or stored.`,
                }
              : {}),
            providers_checked: providers.length,
            alerts_raised: alerts.length,
            alerts_inserted: inserted,
            alerts_updated: updated,
          }),
          {
            status: notDone === 0 ? 200 : 500,
            headers: { "Content-Type": "application/json" },
          },
        );
      } catch (error) {
        console.error("scraper-health-check error:", getErrorMessage(error));
        return new Response(
          JSON.stringify({ success: false, error: "Internal server error" }),
          {
            headers: { "Content-Type": "application/json" },
            status: 500,
          },
        );
      }
    }),
  ),
);
