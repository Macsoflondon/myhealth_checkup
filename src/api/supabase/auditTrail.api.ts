/** The audit trail behind System logs, Audit console and Change log. */
import { supabase } from "@/integrations/supabase/client";
import { toReadError, toWriteError } from "@/lib/admin/read-error";

/** What unified_audit_log joins together. */
export const LOG_SOURCES = [
  "audit_logs",
  "role_audit_log",
  "admin_activity_log",
  "edge_function_logs",
  "protected_call_log",
  "csp_reports",
  "cron_run_log",
  "ai_operation_logs",
] as const;
export type LogSource = (typeof LOG_SOURCES)[number];

export interface LogRow {
  source: string;
  id: string;
  event_time: string;
  actor_id: string | null;
  action: string | null;
  target_table: string | null;
  target_id: string | null;
  ip_address: string | null;
  severity: string | null;
  payload: unknown;
}

export interface LogPage {
  /** Rows that match, however many are listed. */
  total: number;
  rows: LogRow[];
}

const COLUMNS =
  "source, id, event_time, actor_id, action, target_table, target_id, ip_address, severity, payload";

export async function fetchLog(options: {
  source: LogSource | "all";
  since?: string;
  limit: number;
}): Promise<LogPage> {
  let query = supabase
    .from("unified_audit_log")
    .select(COLUMNS, { count: "exact" })
    .order("event_time", { ascending: false })
    .limit(options.limit);
  if (options.source !== "all") query = query.eq("source", options.source);
  if (options.since) query = query.gte("event_time", options.since);
  const { data, error, count } = await query;
  if (error) throw toReadError(error);
  const rows = (data ?? []) as LogRow[];
  return { total: count ?? rows.length, rows };
}

/** The sources Audit console searches and exports. */
export const AUDIT_SOURCES = [
  "audit_logs",
  "admin_activity_log",
  "role_audit_log",
  "protected_call_log",
  "csp_reports",
] as const satisfies readonly LogSource[];
export type AuditSource = (typeof AUDIT_SOURCES)[number];

const ROWS_PER_SOURCE = 500;

export interface AuditTrail {
  /** Rows of each source read in this period, however many are listed. */
  totals: Partial<Record<AuditSource, number>>;
  /** Newest first, at most 500 of each source. */
  rows: LogRow[];
}

/** One failed source fails the read: a trail with a silent gap is no trail. */
export async function fetchAuditTrail(
  source: AuditSource | "all",
  hours: number,
): Promise<AuditTrail> {
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const sources = source === "all" ? AUDIT_SOURCES : [source];
  const pages = await Promise.all(
    sources.map((name) =>
      fetchLog({ source: name, since, limit: ROWS_PER_SOURCE }),
    ),
  );
  return {
    totals: Object.fromEntries(
      sources.map((name, index) => [name, pages[index].total]),
    ),
    rows: pages
      .flatMap((page) => page.rows)
      .sort((a, b) => b.event_time.localeCompare(a.event_time)),
  };
}

/** Records in the change log that someone took a copy of the trail. */
export async function logAuditExport(
  scope: string,
  detail: { rows_exported: number; filter_search: string | null },
): Promise<void> {
  const { data } = await supabase.auth.getUser();
  const { error } = await supabase.from("admin_activity_log").insert({
    admin_user_id: data.user?.id ?? null,
    action: "audit_console_export",
    resource_type: "audit_logs",
    resource_name: scope,
    new_value: detail,
    success: true,
  });
  if (error) throw toWriteError(error);
}

export interface ActivityRow {
  id: string;
  action: string;
  admin_user_id: string | null;
  resource_type: string;
  resource_id: string | null;
  resource_name: string | null;
  old_value: unknown;
  new_value: unknown;
  success: boolean | null;
  error_message: string | null;
  created_at: string;
}

export async function fetchActivity(
  days: number,
  limit = 500,
): Promise<{ total: number; rows: ActivityRow[] }> {
  const { data, error, count } = await supabase
    .from("admin_activity_log")
    .select(
      "id, action, admin_user_id, resource_type, resource_id, resource_name, old_value, new_value, success, error_message, created_at",
      { count: "exact" },
    )
    .gte("created_at", new Date(Date.now() - days * 86_400_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw toReadError(error);
  const rows = (data ?? []) as ActivityRow[];
  return { total: count ?? rows.length, rows };
}

/**
 * The newest IndexNow send, from its change log row (action
 * indexnow_submitted, written by indexnow-submit). Null: none is recorded.
 */
export interface IndexNowSend {
  at: string;
  submitted: number | null;
  total: number | null;
}

export async function fetchLastIndexNowSend(): Promise<IndexNowSend | null> {
  const { data, error } = await supabase
    .from("admin_activity_log")
    .select("created_at, new_value")
    .eq("action", "indexnow_submitted")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw toReadError(error);
  if (!data) return null;
  const figures = (data.new_value ?? {}) as Record<string, unknown>;
  const count = (key: string) =>
    typeof figures[key] === "number" ? figures[key] : null;
  return {
    at: data.created_at,
    submitted: count("submitted"),
    total: count("total"),
  };
}
