/** The audit trail behind System logs, Audit console and Change log. */
import { supabase } from "@/integrations/supabase/client";
import {
  olderRows,
  toPage,
  type Cursor,
  type Page,
} from "@/api/supabase/older-rows";
import { actionPattern, type AdminRun } from "@/lib/admin/change-log-labels";
import { likeLiteral, UUID_PATTERN } from "@/lib/admin/control-data";
import { errorText, toReadError, toWriteError } from "@/lib/admin/read-error";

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

/** Where a search in System logs looks. */
export type LogColumn = "action" | "target_table" | "target_id";

/**
 * One page of the log. The source, the dates and the search are asked of the
 * database, so a row counts however old it is.
 */
export async function fetchLogPage(options: {
  source: LogSource | "all";
  /** From this moment. */
  since?: string;
  /** Up to, and not counting, this moment. */
  until?: string;
  find?: { column: LogColumn; text: string };
  before: Cursor | null;
  limit: number;
}): Promise<Page<LogRow>> {
  let query = supabase
    .from("unified_audit_log")
    .select(COLUMNS, options.before ? undefined : { count: "exact" });
  if (options.source !== "all") query = query.eq("source", options.source);
  if (options.since) query = query.gte("event_time", options.since);
  if (options.until) query = query.lt("event_time", options.until);
  const text = options.find?.text.trim();
  if (options.find && text)
    query =
      options.find.column === "action"
        ? query.filter("action", "imatch", actionPattern(text))
        : query.ilike(options.find.column, `%${likeLiteral(text)}%`);
  const { data, error, count } = await olderRows(
    query,
    "event_time",
    options.before,
    options.limit,
  );
  if (error) throw toReadError(error);
  return toPage(
    (data ?? []) as LogRow[],
    count,
    options.limit,
    (row) => row.event_time,
  );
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

const RUN_TYPES: Partial<Record<AdminRun, string>> = {
  price_sync_requested: "price_sync",
  recovery_token_sent: "admin_account",
};

/** The change log row of a run. A row that fails to be written stops nothing. */
async function logRun(
  run: AdminRun,
  about: string,
  failure: string | null,
): Promise<void> {
  try {
    const { data } = await supabase.auth.getUser();
    const { error } = await supabase.from("admin_activity_log").insert({
      admin_user_id: data.user?.id ?? null,
      action: run,
      resource_type: RUN_TYPES[run] ?? "edge_function",
      resource_name: about,
      success: failure === null,
      error_message: failure,
    });
    if (error) console.error("change log not written:", error.message);
  } catch (error) {
    console.error("change log not written:", error);
  }
}

/**
 * Runs what an admin pressed and writes who pressed it, and whether it
 * worked, to the change log. The answer or the error passes through.
 */
export async function recorded<T>(
  run: AdminRun,
  about: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    const answer = await work();
    await logRun(run, about, null);
    return answer;
  } catch (error) {
    await logRun(run, about, errorText(error));
    throw error;
  }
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

/** Where a search in the change log looks. */
export type ActivityColumn =
  "action" | "resource_name" | "resource_id" | "admin_user_id";

const ACTIVITY_COLUMNS =
  "id, action, admin_user_id, resource_type, resource_id, resource_name, old_value, new_value, success, error_message, created_at";

/** One page of the change log. Every filter is asked of the database. */
export async function fetchActivity(options: {
  days: number;
  resourceType?: string;
  find?: { column: ActivityColumn; text: string };
  before: Cursor | null;
  limit: number;
  now?: number;
}): Promise<Page<ActivityRow>> {
  const since = (options.now ?? Date.now()) - options.days * 86_400_000;
  let query = supabase
    .from("admin_activity_log")
    .select(ACTIVITY_COLUMNS, options.before ? undefined : { count: "exact" })
    .gte("created_at", new Date(since).toISOString());
  if (options.resourceType)
    query = query.eq("resource_type", options.resourceType);
  const text = options.find?.text.trim();
  if (options.find && text) {
    const { column } = options.find;
    const pattern = `%${likeLiteral(text)}%`;
    if (column === "admin_user_id") {
      if (!UUID_PATTERN.test(text))
        throw new Error("Paste the whole admin id to search by it.");
      query = query.eq(column, text);
    } else {
      // An action is found by its words on this page as well as by its name.
      query =
        column === "action"
          ? query.filter("action", "imatch", actionPattern(text))
          : query.ilike(column, pattern);
    }
  }
  const { data, error, count } = await olderRows(
    query,
    "created_at",
    options.before,
    options.limit,
  );
  if (error) throw toReadError(error);
  return toPage(
    (data ?? []) as ActivityRow[],
    count,
    options.limit,
    (row) => row.created_at,
  );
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
