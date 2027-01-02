/**
 * Figures the database counts for Crux Control (migrations 20261229160100 and
 * 20261229160200). A browser read returns at most 1,000 rows, so a total added
 * up here from rows is wrong without saying so. Each function checks the admin
 * role and the two-step sign-in itself.
 */
import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";

type Figures =
  "admin_live_metrics" | "admin_platform_health" | "admin_soc_summary";

/** A function that answers with one JSON object. */
async function readFigures<T>(
  name: Figures,
  args?: { p_days?: number },
): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw toReadError(error);
  if (data === null || data === undefined)
    throw new Error("The database gave an empty answer.");
  return data as T;
}

/** A row of system_health_state, written every ten minutes. */
export interface HealthCheck {
  check_id: string;
  label: string;
  /** "ok", or "down" once a check has failed often enough to count. */
  status: string;
  detail: string | null;
  consecutive_failures: number;
  failing_since: string | null;
  last_checked_at: string;
}

interface OpenIncidents {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface PlatformHealthFigures {
  measured_at: string;
  checks: HealthCheck[];
  /** Open or acknowledged now, whenever they began. */
  incidents: OpenIncidents;
  open_alerts: number;
  catalogue: {
    listed_tests: number;
    providers: number;
    master_tests: number;
    /** Links in use: one for each listed test. Discontinued links are left out. */
    provider_links: number;
    /**
     * Active master tests with a link in use. Absent until migration
     * 20261229170000 has run.
     */
    master_tests_linked?: number;
  };
  /** The last 24 hours. */
  price_syncs: {
    runs: number;
    failed: number;
    partial: number;
    last_started_at: string | null;
  };
}

export const fetchPlatformHealth = (): Promise<PlatformHealthFigures> =>
  readFigures("admin_platform_health");

export interface FunctionStats {
  function_name: string;
  calls: number;
  /** Refused scheduled or server calls, crashes and 5xx answers. */
  failures: number;
  /** Visitors and admins refused with a 4xx: the right answer. */
  refused: number;
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
  last_called_at: string;
  last_failure_at: string | null;
  last_failure: string | null;
  last_failure_caller: string | null;
}

export async function fetchFunctionStats(
  hours: number,
): Promise<FunctionStats[]> {
  const { data, error } = await supabase.rpc("admin_function_stats", {
    p_hours: hours,
  });
  if (error) throw toReadError(error);
  if (!data) throw new Error("The database gave an empty answer.");
  return data;
}

export interface SocSummary {
  since: string;
  generated_at: string;
  incidents: OpenIncidents & { acknowledged: number };
  functions: {
    calls: number;
    failures: number;
    refused: number;
    /** The oldest call still in the log. */
    kept_from: string | null;
  };
  protected_calls: { total: number; denied: number };
  /** not_started: runs whose SQL raised an error, as pg_cron saw them. */
  cron: { runs: number; not_started: number; failing_now: number };
  csp_reports: number;
  scraper_alerts: { raised: number; open: number };
  security_scans: { total: number; unreviewed_changes: number };
  latest_scan: {
    total: number;
    errors: number;
    warnings: number;
    scanned_at: string;
  } | null;
  /** Counters of the last hour: older ones are deleted. */
  rate_limits: { requests: number; callers: number };
  audit_events: number;
  role_changes: number;
}

export const fetchSocSummary = (days: number): Promise<SocSummary> =>
  readFigures("admin_soc_summary", { p_days: days });

export interface LiveMetrics {
  since: string;
  measured_at: string;
  provider_clicks: number;
  function_calls: number;
  function_failures: number;
  function_refusals: number;
  limited_requests: number;
  limited_callers: number;
  csp_reports: number;
  audit_events: number;
}

export const fetchLiveMetrics = (): Promise<LiveMetrics> =>
  readFigures("admin_live_metrics");

interface PriceChange {
  id: number;
  provider_test_id: string;
  provider_id: string;
  test_name: string;
  old_price: number;
  new_price: number;
  changed_at: string;
}

export interface PriceChanges {
  total: number;
  /** The newest, at most `limit`. */
  rows: PriceChange[];
}

export async function fetchPriceChanges(
  days: number,
  limit = 100,
): Promise<PriceChanges> {
  const { data, error, count } = await supabase
    .from("provider_price_changes")
    .select(
      "id, provider_test_id, provider_id, test_name, old_price, new_price, changed_at",
      { count: "exact" },
    )
    .gte("changed_at", new Date(Date.now() - days * 86_400_000).toISOString())
    .order("changed_at", { ascending: false })
    .limit(limit);
  if (error) throw toReadError(error);
  const rows: PriceChange[] = data ?? [];
  return { total: count ?? rows.length, rows };
}
