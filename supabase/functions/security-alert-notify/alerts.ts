// Pure alert rules for security-alert-notify: the types it sends, who gets
// them and how the email is rendered. No Deno, npm or network imports, so the
// tests and the admin page's parity test use the same code the function runs.
// private.routed_alert_types() holds the same list for the health check, and
// src/lib/admin/alert-types.test.ts fails when the three disagree.

/** Alert types routed to recipients by their alert_types list. */
export const ROUTED_ALERT_TYPES = [
  "cron_failure",
  "rls_failure",
  "backup_restore_failure",
  "system_down",
  "system_recovered",
  "soc_incident_opened",
] as const;
export type RoutedAlertType = (typeof ROUTED_ALERT_TYPES)[number];

/** Sent to one chosen recipient only, never routed by alert_types. */
export const TEST_ALERT_TYPE = "test_alert";
export type AlertType = RoutedAlertType | typeof TEST_ALERT_TYPE;

export interface AlertPayload {
  alert_type: AlertType;
  subject: string;
  /** One line per affected system or fact. */
  lines?: string[];
  job_name?: string;
  started_at?: string;
  finished_at?: string;
  duration_ms?: number;
  error_message?: string;
  evidence_path?: string;
  log_row_id?: string;
  details?: Record<string, unknown>;
  /** test_alert only: the security_alert_recipients row to send to. */
  recipient_id?: string;
  /** When true, render only and return the to/subject/html. No send, no database read. */
  dry_run?: boolean;
}

const EVIDENCE_NOTE =
  "Attach this email to the quarterly Cyber Essentials evidence pack.";
const REMINDER_NOTE =
  "While a problem lasts you get a reminder once a day for three days, then once a week, and one more email when it is fixed.";

export const INTRO: Record<AlertType, string> = {
  cron_failure: `These scheduled jobs did not do their work. ${REMINDER_NOTE}`,
  rls_failure: `A check of the access rules found something open that should be closed. ${EVIDENCE_NOTE}`,
  backup_restore_failure: `The backup restore test did not pass. ${EVIDENCE_NOTE}`,
  system_down: `These parts of YourHealth Checkup stopped working as they should. ${REMINDER_NOTE}`,
  system_recovered: "These parts of YourHealth Checkup work again.",
  soc_incident_opened:
    "SOC watch opened a critical or high incident, or an open one became critical or high. Later signals for the same problem join it and do not email again.",
  test_alert:
    "This is a test from the Alert routing page in Crux Control. If you received it, alerts reach this address.",
};

export const ALERT_ROUTING_URL =
  "https://myhealthcheckup.co.uk/control/alert-routing";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isAlertType(value: unknown): value is AlertType {
  return (
    value === TEST_ALERT_TYPE ||
    (ROUTED_ALERT_TYPES as readonly unknown[]).includes(value)
  );
}

/** Why a payload is refused, or null when it can be sent. */
export function payloadProblem(payload: unknown): string | null {
  if (!payload || typeof payload !== "object")
    return "alert_type and subject required";
  const p = payload as Record<string, unknown>;
  if (
    typeof p["alert_type"] !== "string" ||
    typeof p["subject"] !== "string" ||
    !p["subject"]
  )
    return "alert_type and subject required";
  if (!isAlertType(p["alert_type"]))
    return "alert_type is not one this function sends";
  // An incident email with nothing to say is a fault in the caller.
  if (p["alert_type"] === "soc_incident_opened" && !hasLines(p["lines"]))
    return "soc_incident_opened needs at least one line";
  if (
    p["alert_type"] === TEST_ALERT_TYPE &&
    (typeof p["recipient_id"] !== "string" || !UUID.test(p["recipient_id"]))
  )
    return "test_alert needs the recipient_id of one recipient";
  return null;
}

function hasLines(lines: unknown): boolean {
  return (
    Array.isArray(lines) &&
    lines.some((line) => typeof line === "string" && line.trim() !== "")
  );
}

export interface RecipientRow {
  id: string;
  email: string;
  enabled: boolean;
  alert_types: string[] | null;
}

/**
 * The addresses an alert goes to. A routed alert goes to every enabled
 * recipient whose alert_types hold its type. A test alert goes to the one
 * chosen recipient, and only while that recipient is enabled.
 */
export function recipientsFor(
  payload: Pick<AlertPayload, "alert_type" | "recipient_id">,
  rows: readonly RecipientRow[],
): string[] {
  const enabled = rows.filter((row) => row.enabled === true);
  if (payload.alert_type === TEST_ALERT_TYPE)
    return enabled
      .filter((row) => row.id === payload.recipient_id)
      .slice(0, 1)
      .map((row) => row.email);
  return enabled
    .filter((row) => (row.alert_types ?? []).includes(payload.alert_type))
    .map((row) => row.email);
}

export function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}

export function renderHtml(p: AlertPayload): string {
  const rows: [string, string | undefined][] = [
    ["Alert type", p.alert_type],
    ["Job / context", p.job_name],
    ["Started", p.started_at],
    ["Finished", p.finished_at],
    ["Duration (ms)", p.duration_ms?.toString()],
    ["Error", p.error_message],
    ["Evidence pack", p.evidence_path],
    ["Log row id", p.log_row_id],
  ];
  const tbody = rows
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px;border:1px solid #eee;font-weight:600">${k}</td><td style="padding:6px 12px;border:1px solid #eee"><code>${escapeHtml(String(v))}</code></td></tr>`,
    )
    .join("");
  const lines = Array.isArray(p.lines)
    ? p.lines
        .filter((l) => typeof l === "string" && l.trim() !== "")
        .slice(0, 50)
    : [];
  const linesBlock = lines.length
    ? `<ul style="padding-left:20px;line-height:1.5">${lines
        .map((l) => `<li>${escapeHtml(l.slice(0, 600))}</li>`)
        .join("")}</ul>`
    : "";
  const intro =
    INTRO[p.alert_type] ?? "Automated YourHealth Checkup operational alert.";
  const detailsBlock = p.details
    ? `<h3 style="margin-top:24px">Details</h3><pre style="background:#f6f8fa;padding:12px;border-radius:6px;font-size:12px;overflow:auto">${escapeHtml(JSON.stringify(p.details, null, 2))}</pre>`
    : "";
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#111">
    <h2 style="color:#e70d69;margin:0 0 12px">${escapeHtml(p.subject)}</h2>
    <p style="color:#444">${escapeHtml(intro)}</p>
    ${linesBlock}
    ${tbody ? `<table style="border-collapse:collapse;border:1px solid #eee">${tbody}</table>` : ""}
    ${detailsBlock}
    <p style="color:#888;font-size:12px;margin-top:24px">YourHealth Checkup monitoring. Choose who gets which alert in Crux Control: <a href="${ALERT_ROUTING_URL}">${ALERT_ROUTING_URL}</a></p>
  </div>`;
}
