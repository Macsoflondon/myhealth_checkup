/**
 * Read layer for Crux Control's operations pages. Every call runs as the
 * signed-in admin: the database functions check the admin role (and the
 * two-step sign-in where they say so), and table reads go through RLS.
 */
import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";

export interface CronJobOverview {
  jobname: string;
  schedule: string;
  active: boolean;
  runs_24h: number;
  failures_24h: number;
  last_status: string | null;
  last_run_at: string | null;
  last_duration_ms: number | null;
  avg_duration_ms_24h: number | null;
  last_error: string | null;
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** One row per pg_cron job, from admin_cron_overview(). */
export async function fetchCronOverview(): Promise<CronJobOverview[]> {
  const { data, error } = await supabase.rpc("admin_cron_overview");
  if (error) throw toReadError(error);
  return (data ?? []).map((row) => ({
    jobname: row.jobname,
    schedule: row.schedule,
    active: row.active,
    runs_24h: toNumber(row.runs_24h) ?? 0,
    failures_24h: toNumber(row.failures_24h) ?? 0,
    last_status: row.last_status ?? null,
    last_run_at: row.last_run_at ?? null,
    last_duration_ms: toNumber(row.last_duration_ms),
    avg_duration_ms_24h: toNumber(row.avg_duration_ms_24h),
    last_error: row.last_error ?? null,
  }));
}

interface WebVitalRow {
  metric: string;
  route: string;
  samples: number;
  p75: number;
  poor: number;
}

export interface WebVitalsSummary {
  totalSamples: number;
  rows: WebVitalRow[];
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Flattens mcp_web_vitals_summary() into one row per route and metric. */
function flattenWebVitals(summary: unknown): WebVitalsSummary {
  if (!isObject(summary)) return { totalSamples: 0, rows: [] };
  const rows: WebVitalRow[] = [];
  const routes = Array.isArray(summary["by_route"]) ? summary["by_route"] : [];
  for (const entry of routes) {
    if (!isObject(entry) || !isObject(entry["metrics"])) continue;
    const route =
      typeof entry["route"] === "string" ? entry["route"] : "unknown";
    for (const [metric, stats] of Object.entries(entry["metrics"])) {
      if (!isObject(stats)) continue;
      const samples = toNumber(stats["samples"]) ?? 0;
      rows.push({
        metric,
        route,
        samples,
        p75: toNumber(stats["p75"]) ?? 0,
        poor: Math.round((toNumber(stats["poor_share"]) ?? 0) * samples),
      });
    }
  }
  // p75 is a time for one measure and a score for another, so it cannot break
  // a tie: the share of poor loads can.
  const share = (row: WebVitalRow) => row.poor / Math.max(row.samples, 1);
  rows.sort(
    (a, b) => b.poor - a.poor || share(b) - share(a) || b.samples - a.samples,
  );
  return { totalSamples: toNumber(summary["total_samples"]) ?? 0, rows };
}

/**
 * Web vitals through mcp_web_vitals_summary(). Signed-in users cannot select
 * from web_vitals directly, so a table read always came back empty.
 */
export async function fetchWebVitalsSummary(
  days: number,
  routeLimit = 20,
): Promise<WebVitalsSummary> {
  const { data, error } = await supabase.rpc("mcp_web_vitals_summary", {
    p_days: days,
    p_limit: routeLimit,
  });
  if (error) throw toReadError(error);
  return flattenWebVitals(data);
}
