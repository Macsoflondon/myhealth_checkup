import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import type { PlatformHealthFigures } from "../../../api/supabase/control-figures.api";
import type { PriceSyncStatusRow } from "../../../api/supabase/priceSync.api";
import { platformHealth, staleSyncReason } from "../../admin/platform-health";
import { truncate } from "../shared";
import { runAdminTool } from "../admin-guard";

const FAILURE = new Set([
  "failed",
  "failure",
  "error",
  "errored",
  "timeout",
  "timed_out",
  "cancelled",
  "aborted",
]);

// Until 29/12/2026 this tool read scraping_jobs, a table nothing has written
// since 12/09/2026, and called all twelve of its rows overdue. It now reads
// what Crux Control's Platform health tab reads and scores it the same way.
export default defineTool({
  name: "get_platform_health",
  title: "Get platform health",
  description:
    "Platform health as Crux Control shows it: the score out of 100 with each reason it fell, health checks that are down, open incidents, and each provider's last price sync. Also run counts for the chosen window, computed in the database; runs still in progress are reported separately and never counted as failures. No patient data; pseudonymous user IDs may be included. Free-text fields are truncated to 200 characters.",
  inputSchema: {
    hours: z.number().int().min(1).max(720).default(72),
  },
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (args, ctx) =>
    runAdminTool(ctx, "get_platform_health", args, async ({ client }) => {
      const since = new Date(Date.now() - args.hours * 3600_000).toISOString();
      const [figures, syncs, counts, runLog, failingCron] = await Promise.all([
        client.rpc("admin_platform_health"),
        client.rpc("admin_price_sync_status"),
        client.rpc("mcp_platform_health_counts", { p_hours: args.hours }),
        client
          .from("scrape_run_log")
          .select(
            "started_at, completed_at, status, tests_scraped, tests_promoted, verification_failures, trigger_source",
          )
          .gte("started_at", since)
          .order("started_at", { ascending: false })
          .limit(50),
        client
          .from("cron_run_log")
          .select("job_name, started_at, finished_at, status, error_message")
          .gte("started_at", since)
          .in("status", [...FAILURE])
          .order("started_at", { ascending: false })
          .limit(50),
      ]);
      const firstError =
        figures.error ??
        syncs.error ??
        counts.error ??
        runLog.error ??
        failingCron.error;
      if (firstError) return { error: firstError.message };
      // No score from half the figures: a missing read could hide a fault.
      if (!figures.data || !Array.isArray(syncs.data))
        return { error: "The database gave an empty answer." };

      const health = figures.data as PlatformHealthFigures;
      const providers = syncs.data as PriceSyncStatusRow[];
      const now = Date.now();
      const { score, state, reasons, checksRun, lastCheckedAt } =
        platformHealth(health, providers, now);
      return {
        payload: {
          health_score: score,
          health_state: state,
          health_reasons: reasons.map(({ label, detail, points }) => ({
            label,
            detail: truncate(detail),
            points_lost: points,
          })),
          checks_run: checksRun,
          checks_last_ran_at: lastCheckedAt,
          checks_down: health.checks
            .filter((check) => check.status !== "ok")
            .map(({ check_id, label, detail, failing_since }) => ({
              check_id,
              label,
              detail: truncate(detail),
              failing_since,
            })),
          open_incidents: health.incidents,
          open_scraper_alerts: health.open_alerts,
          catalogue: health.catalogue,
          price_syncs: providers.map((row) => ({
            provider_id: row.provider_id,
            listed_tests: row.active_tests,
            last_status: row.last_cycle?.status ?? null,
            last_finished_at: row.last_cycle?.finished_at ?? null,
            next_scheduled_at: row.next_scheduled_at,
            queued_jobs: row.queued_jobs,
            problem: staleSyncReason(row, now),
          })),
          window_hours: args.hours,
          ...((counts.data ?? {}) as Record<string, unknown>),
          recent_link_checks_and_promotions: runLog.data ?? [],
          recent_failing_cron_runs: (
            (failingCron.data ?? []) as Array<{ error_message: string | null }>
          ).map((c) => ({ ...c, error_message: truncate(c.error_message) })),
        },
      };
    }),
});
