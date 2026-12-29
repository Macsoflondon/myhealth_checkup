/** What the Clinical safety tab watches, each with its own limit on age. */
import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";
import {
  aiFailureEvent,
  engineRunEvent,
  incidentEvent,
  type SafetyEvent,
} from "@/lib/admin/clinical-safety";

export const SAFETY_DAYS = 7;
const ROWS = 200;

export interface EngineFreeze {
  id: string;
  path: string;
  reason: string;
  created_at: string;
}

export interface ClinicalSafety {
  /** Newest first. */
  events: SafetyEvent[];
  /** Rows that match, however many are listed. */
  matching: number;
  freezes: EngineFreeze[];
}

export async function fetchClinicalSafety(
  now: number = Date.now(),
): Promise<ClinicalSafety> {
  const since = new Date(now - SAFETY_DAYS * 86_400_000).toISOString();
  const exact = { count: "exact" as const };
  const [incidents, ai, runs, freezes] = await Promise.all([
    // Open means open: a closed incident is history, not a safety signal.
    supabase
      .from("soc_incidents")
      .select("id, severity, title, summary, last_seen_at", exact)
      .in("status", ["open", "acknowledged"])
      .order("last_seen_at", { ascending: false })
      .limit(ROWS),
    // success is null when no call was made. That is not a failure.
    supabase
      .from("ai_operation_logs")
      .select(
        "id, job_type, model, error_type, error_message, metadata, created_at",
        exact,
      )
      .eq("success", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(ROWS),
    supabase
      .from("engine_runs")
      .select("id, skill, scope, status, current_stage, started_at", exact)
      .in("status", ["failed", "blocked"])
      .gte("started_at", since)
      .order("started_at", { ascending: false })
      .limit(ROWS),
    supabase
      .from("engine_freezes")
      .select("id, path, reason, created_at")
      .eq("active", true)
      .order("created_at", { ascending: false }),
  ]);
  const error =
    incidents.error ?? ai.error ?? runs.error ?? freezes.error ?? null;
  if (error) throw toReadError(error);

  return {
    events: [
      ...(incidents.data ?? []).map(incidentEvent),
      ...(ai.data ?? []).map(aiFailureEvent),
      ...(runs.data ?? []).map(engineRunEvent),
    ].sort((a, b) => b.at.localeCompare(a.at)),
    matching: (incidents.count ?? 0) + (ai.count ?? 0) + (runs.count ?? 0),
    freezes: freezes.data ?? [],
  };
}
