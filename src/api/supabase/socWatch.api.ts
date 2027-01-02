/**
 * The rows behind SOC watch: what each security source recorded that someone
 * may need to look at. Totals come from admin_soc_summary(), which counts in
 * the database. This reads the newest rows of each source and says how many
 * match, so a short list never passes for the whole.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { alertSubject, alertWords } from "@/lib/admin/alert-words";
import { toReadError } from "@/lib/admin/read-error";
import {
  compareSeverityThenTime,
  humaniseToken,
  maskSensitiveIdentifier,
  networkLabel,
  normaliseSocSeverity,
  severityFromHttpStatus,
  type SocSeverity,
} from "@/lib/socWatchUtils";

type PublicTables = Database["public"]["Tables"];
type Row<Name extends keyof PublicTables> = PublicTables[Name]["Row"];

export const SOC_SOURCES = [
  "security-scan",
  "operational-alert",
  "scraper-alert",
  "edge-function",
  "protected-call",
  "cron",
  "csp",
  "audit",
  "role-audit",
] as const;
export type SocSource = (typeof SOC_SOURCES)[number];

export interface SocSignal {
  id: string;
  source: SocSource;
  severity: SocSeverity;
  title: string;
  description: string;
  occurredAt: string;
  status: "open" | "resolved" | "logged";
  entity: string;
  evidence: string;
}

export interface SocSignals {
  /** Most severe first, then newest. */
  signals: SocSignal[];
  /** How many rows of each source match, however many are listed here. */
  matching: Partial<Record<SocSource, number>>;
  unread: { source: SocSource; reason: string }[];
}

const SOC_ROWS_PER_SOURCE = 100;

const join = (parts: (string | number | null | undefined)[]): string =>
  parts
    .filter((part) => part !== null && part !== undefined && part !== "")
    .join(" · ");

function securityScanSignal(
  row: Pick<
    Row<"security_scan_snapshots">,
    | "id"
    | "total_findings"
    | "warn_count"
    | "error_count"
    | "acknowledged_at"
    | "scanned_at"
  >,
): SocSignal {
  return {
    id: `security-${row.id}`,
    source: "security-scan",
    severity: row.error_count > 0 ? "high" : "medium",
    title: "Security findings changed",
    description: join([
      `${row.total_findings} findings after the change`,
      `${row.error_count} errors`,
      `${row.warn_count} warnings`,
    ]),
    occurredAt: row.scanned_at,
    status: row.acknowledged_at ? "resolved" : "open",
    entity: "Security scan",
    evidence: row.id,
  };
}

function scraperAlertSignal(
  row: Pick<
    Row<"scraper_alerts">,
    | "id"
    | "provider_id"
    | "alert_type"
    | "severity"
    | "message"
    | "created_at"
    | "acknowledged"
  >,
): SocSignal {
  return {
    id: `scraper-${row.id}`,
    source: "scraper-alert",
    severity: normaliseSocSeverity(row.severity),
    title: alertWords(row.alert_type),
    description: row.message,
    occurredAt: row.created_at,
    status: row.acknowledged ? "resolved" : "open",
    entity: alertSubject(row.provider_id),
    evidence: row.id,
  };
}

function operationalAlertSignal(
  row: Pick<
    Row<"operational_alerts">,
    | "id"
    | "title"
    | "message"
    | "severity"
    | "source"
    | "entity_type"
    | "entity_name"
    | "last_seen_at"
    | "is_resolved"
    | "occurrence_count"
  >,
): SocSignal {
  return {
    id: `ops-${row.id}`,
    source: "operational-alert",
    severity: normaliseSocSeverity(row.severity),
    title: row.title,
    description: join([row.message, `seen ${row.occurrence_count ?? 1} times`]),
    occurredAt: row.last_seen_at,
    status: row.is_resolved ? "resolved" : "open",
    entity: join([row.source, row.entity_type, row.entity_name]),
    evidence: row.id,
  };
}

function cspSignal(
  row: Pick<
    Row<"csp_reports">,
    "id" | "blocked_uri" | "document_uri" | "violated_directive" | "received_at"
  >,
): SocSignal {
  return {
    id: `csp-${row.id}`,
    source: "csp",
    severity: "medium",
    title: "Blocked by the browser (CSP)",
    description: join([
      row.violated_directive,
      row.blocked_uri ? `blocked ${row.blocked_uri}` : null,
    ]),
    occurredAt: row.received_at,
    status: "logged",
    entity: row.document_uri ?? "Browser policy",
    evidence: row.id,
  };
}

function cronSignal(
  row: Pick<
    Row<"cron_run_log">,
    "id" | "job_name" | "error_message" | "started_at" | "finished_at"
  >,
): SocSignal {
  return {
    id: `cron-${row.id}`,
    source: "cron",
    severity: "high",
    title: "Scheduled job failed",
    description: row.error_message ?? "The job logged no reason.",
    occurredAt: row.finished_at ?? row.started_at,
    status: "open",
    entity: row.job_name,
    evidence: row.id,
  };
}

function edgeFunctionSignal(
  row: Pick<
    Row<"edge_function_logs">,
    | "id"
    | "function_name"
    | "status"
    | "error_message"
    | "http_status"
    | "duration_ms"
    | "created_at"
    | "triggered_by"
  >,
): SocSignal {
  const byStatus = severityFromHttpStatus(row.http_status);
  return {
    id: `edge-${row.id}`,
    source: "edge-function",
    severity: byStatus === "info" ? normaliseSocSeverity(row.status) : byStatus,
    title: "Server function failed",
    description: join([
      row.error_message,
      row.http_status !== null ? `HTTP ${row.http_status}` : null,
      row.duration_ms !== null ? `${row.duration_ms} ms` : null,
    ]),
    occurredAt: row.created_at,
    status: "open",
    entity: row.function_name,
    evidence: join([
      row.id,
      row.triggered_by ? `from ${row.triggered_by}` : null,
    ]),
  };
}

function protectedCallSignal(
  row: Pick<
    Row<"protected_call_log">,
    | "id"
    | "function_name"
    | "status"
    | "caller_id"
    | "ip_address"
    | "created_at"
  >,
): SocSignal {
  return {
    id: `protected-${row.id}`,
    source: "protected-call",
    severity: "medium",
    title:
      row.status === "denied"
        ? "Protected call refused"
        : "Protected call failed",
    description: join([
      row.caller_id ? `caller ${maskSensitiveIdentifier(row.caller_id)}` : null,
      row.ip_address
        ? /^[0-9a-f]{64}$/.test(row.ip_address)
          ? networkLabel(row.ip_address)
          : `IP ${maskSensitiveIdentifier(row.ip_address)}`
        : null,
    ]),
    occurredAt: row.created_at,
    status: "open",
    entity: row.function_name,
    evidence: row.id,
  };
}

function auditLogSignal(
  row: Pick<
    Row<"audit_logs">,
    | "id"
    | "action"
    | "table_name"
    | "reason_code"
    | "data_classification"
    | "created_at"
    | "user_id"
  >,
): SocSignal {
  const sensitive = ["C3", "C4"].includes(row.data_classification ?? "");
  return {
    id: `audit-${row.id}`,
    source: "audit",
    severity: sensitive ? "medium" : "info",
    title: `${humaniseToken(row.action)} on ${humaniseToken(row.table_name)}`,
    description: join([
      row.reason_code ? `reason ${row.reason_code}` : null,
      row.data_classification ? `class ${row.data_classification}` : null,
    ]),
    occurredAt: row.created_at,
    status: "logged",
    entity: row.table_name,
    evidence: maskSensitiveIdentifier(row.user_id),
  };
}

function roleAuditSignal(
  row: Pick<
    Row<"role_audit_log">,
    "id" | "action" | "role" | "actor_id" | "target_user_id" | "created_at"
  >,
): SocSignal {
  return {
    id: `role-${row.id}`,
    source: "role-audit",
    severity: row.role === "admin" ? "high" : "medium",
    title: `${humaniseToken(row.role)} role ${humaniseToken(row.action)}`,
    description: join([
      `actor ${maskSensitiveIdentifier(row.actor_id)}`,
      `target ${maskSensitiveIdentifier(row.target_user_id)}`,
    ]),
    occurredAt: row.created_at,
    status: "logged",
    entity: "Access control",
    evidence: row.id,
  };
}

interface SourceRead {
  source: SocSource;
  signals: SocSignal[];
  total: number;
  error: Error | null;
}

async function read<R>(
  source: SocSource,
  query: PromiseLike<{
    data: R[] | null;
    error: { message: string; code?: string } | null;
    count: number | null;
  }>,
  toSignal: (row: R) => SocSignal,
): Promise<SourceRead> {
  const { data, error, count } = await query;
  const signals = (data ?? []).map(toSignal);
  return {
    source,
    signals,
    total: count ?? signals.length,
    error: error ? toReadError(error) : null,
  };
}

export async function fetchSocSignals(
  days: number,
  now: number = Date.now(),
): Promise<SocSignals> {
  const since = new Date(now - days * 86_400_000).toISOString();
  const exact = { count: "exact" as const };
  const newest = { ascending: false };
  const reads = await Promise.all([
    // Whatever is still open is listed, however old it is.
    read(
      "security-scan",
      supabase
        .from("security_scan_snapshots")
        .select(
          "id, total_findings, warn_count, error_count, acknowledged_at, scanned_at",
          exact,
        )
        .eq("has_diff", true)
        .or(`acknowledged_at.is.null,scanned_at.gte.${since}`)
        .order("scanned_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      securityScanSignal,
    ),
    read(
      "scraper-alert",
      supabase
        .from("scraper_alerts")
        .select(
          "id, provider_id, alert_type, severity, message, created_at, acknowledged",
          exact,
        )
        .or(`acknowledged.eq.false,created_at.gte.${since}`)
        .order("created_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      scraperAlertSignal,
    ),
    read(
      "operational-alert",
      supabase
        .from("operational_alerts")
        .select(
          "id, title, message, severity, source, entity_type, entity_name, last_seen_at, is_resolved, occurrence_count",
          exact,
        )
        .or(`is_resolved.eq.false,last_seen_at.gte.${since}`)
        .order("last_seen_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      operationalAlertSignal,
    ),
    // Failures only, by the same rule as admin_soc_summary(): a visitor who
    // was refused got the right answer.
    read(
      "edge-function",
      supabase
        .from("edge_function_logs")
        .select(
          "id, function_name, status, error_message, http_status, duration_ms, created_at, triggered_by",
          exact,
        )
        .gte("created_at", since)
        .or("status.eq.error,http_status.gte.500")
        .order("created_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      edgeFunctionSignal,
    ),
    read(
      "protected-call",
      supabase
        .from("protected_call_log")
        .select(
          "id, function_name, status, caller_id, ip_address, created_at",
          exact,
        )
        .gte("created_at", since)
        .neq("status", "allowed")
        .order("created_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      protectedCallSignal,
    ),
    read(
      "cron",
      supabase
        .from("cron_run_log")
        .select("id, job_name, error_message, started_at, finished_at", exact)
        .gte("started_at", since)
        .in("status", ["error", "failed"])
        .order("started_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      cronSignal,
    ),
    read(
      "csp",
      supabase
        .from("csp_reports")
        .select(
          "id, blocked_uri, document_uri, violated_directive, received_at",
          exact,
        )
        .gte("received_at", since)
        .order("received_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      cspSignal,
    ),
    read(
      "audit",
      supabase
        .from("audit_logs")
        .select(
          "id, action, table_name, reason_code, data_classification, created_at, user_id",
          exact,
        )
        .gte("created_at", since)
        .order("created_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      auditLogSignal,
    ),
    read(
      "role-audit",
      supabase
        .from("role_audit_log")
        .select("id, action, role, actor_id, target_user_id, created_at", exact)
        .gte("created_at", since)
        .order("created_at", newest)
        .limit(SOC_ROWS_PER_SOURCE),
      roleAuditSignal,
    ),
  ]);

  const failed = reads.filter((source) => source.error !== null);
  if (failed.length === reads.length && failed[0]?.error) throw failed[0].error;
  return {
    signals: reads
      .flatMap((source) => source.signals)
      .sort(compareSeverityThenTime),
    matching: Object.fromEntries(
      reads
        .filter((source) => source.error === null)
        .map((source) => [source.source, source.total]),
    ),
    unread: failed.map((source) => ({
      source: source.source,
      reason: source.error?.message ?? "",
    })),
  };
}
