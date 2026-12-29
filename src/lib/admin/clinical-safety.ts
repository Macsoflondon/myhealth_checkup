/** Turns the rows Clinical safety watches into one list with one severity scale. */
export type SafetySeverity = "critical" | "high" | "medium" | "low";
export const SAFETY_SEVERITIES: readonly SafetySeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
];

export interface SafetyEvent {
  id: string;
  source: "soc_incident" | "ai_operation" | "engine_run";
  severity: SafetySeverity;
  title: string;
  detail: string | null;
  at: string;
}

const known = (value: string): SafetySeverity =>
  SAFETY_SEVERITIES.find((severity) => severity === value) ?? "low";

export const incidentEvent = (row: {
  id: string;
  severity: string;
  title: string;
  summary: string | null;
  last_seen_at: string;
}): SafetyEvent => ({
  id: `soc-${row.id}`,
  source: "soc_incident",
  severity: known(row.severity),
  title: row.title,
  detail: row.summary,
  at: row.last_seen_at,
});

/** The AI service is down for everyone until someone acts. */
const NEEDS_ACTION = new Set([
  "not_configured",
  "out_of_credits",
  "access_denied",
]);
/** One question Claude would not answer or finish: it says nothing about the rest. */
const ONE_REQUEST = new Set(["refused", "truncated"]);

export function aiFailureEvent(row: {
  id: string;
  job_type: string;
  model: string | null;
  error_type: string | null;
  error_message: string | null;
  metadata: unknown;
  created_at: string;
}): SafetyEvent {
  const logged =
    row.metadata !== null &&
    typeof row.metadata === "object" &&
    "failure" in row.metadata
      ? row.metadata.failure
      : null;
  const cause =
    typeof logged === "string"
      ? logged
      : (row.error_type ?? "").replace(/^ai_/, "");
  return {
    id: `ai-${row.id}`,
    source: "ai_operation",
    severity: NEEDS_ACTION.has(cause)
      ? "high"
      : ONE_REQUEST.has(cause)
        ? "low"
        : "medium",
    title: `AI call failed: ${row.job_type}${row.model ? ` (${row.model})` : ""}`,
    detail: row.error_message ?? (cause ? cause.replace(/_/g, " ") : null),
    at: row.created_at,
  };
}

export const engineRunEvent = (row: {
  id: string;
  skill: string;
  scope: string | null;
  status: string;
  current_stage: string;
  started_at: string;
}): SafetyEvent => ({
  id: `run-${row.id}`,
  source: "engine_run",
  severity: row.status === "blocked" ? "critical" : "high",
  title: `${row.skill}: ${row.status} at ${row.current_stage}`,
  detail: row.scope,
  at: row.started_at,
});

export function countBySeverity(
  events: readonly SafetyEvent[],
): Record<SafetySeverity, number> {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const event of events) counts[event.severity] += 1;
  return counts;
}
