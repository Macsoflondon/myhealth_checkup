/** What the Clinical safety tab watches, each with its own limit on age. */
import { supabase } from "@/integrations/supabase/client";
import { toReadError, toWriteError } from "@/lib/admin/read-error";
import {
  aiFailureEvent,
  incidentEvent,
  type SafetyEvent,
} from "@/lib/admin/clinical-safety";

export const SAFETY_DAYS = 7;
const ROWS = 200;

/** The path '*' is the freeze every price sync reads. */
const PRICE_SYNCS = "*";

interface EngineFreeze {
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
  /** Null while the price syncs run. */
  freeze: EngineFreeze | null;
}

export async function fetchClinicalSafety(
  now: number = Date.now(),
): Promise<ClinicalSafety> {
  const since = new Date(now - SAFETY_DAYS * 86_400_000).toISOString();
  const exact = { count: "exact" as const };
  const [incidents, ai, freeze] = await Promise.all([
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
      .from("engine_freezes")
      .select("id, path, reason, created_at")
      .eq("path", PRICE_SYNCS)
      .eq("active", true)
      .maybeSingle(),
  ]);
  const error = incidents.error ?? ai.error ?? freeze.error ?? null;
  if (error) throw toReadError(error);

  return {
    events: [
      ...(incidents.data ?? []).map(incidentEvent),
      ...(ai.data ?? []).map(aiFailureEvent),
    ].sort((a, b) => b.at.localeCompare(a.at)),
    matching: (incidents.count ?? 0) + (ai.count ?? 0),
    freeze: freeze.data,
  };
}

/** Writes the change log row. False when it could not be written. */
async function logFreeze(
  action: "emergency_freeze" | "emergency_unfreeze",
  reason: string,
  failure: string | null,
): Promise<boolean> {
  const { data } = await supabase.auth.getUser();
  const { error } = await supabase.from("admin_activity_log").insert({
    admin_user_id: data.user?.id ?? null,
    action,
    resource_type: "clinical_safety",
    resource_name: "Price syncs",
    new_value: { reason },
    success: failure === null,
    error_message: failure,
  });
  if (error) console.error("change log not written:", error.message);
  return !error;
}

const NOTHING_CHANGED =
  "Nothing changed. Sign in again with your two-step code.";

/** Stops every price sync from its next run. */
export async function freezePriceSyncs(
  reason: string,
): Promise<{ logged: boolean }> {
  const { data: user } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("engine_freezes")
    .upsert(
      {
        path: PRICE_SYNCS,
        reason,
        active: true,
        created_at: new Date().toISOString(),
        created_by: user.user?.id ?? null,
        unfrozen_at: null,
        unfrozen_by: null,
        unfreeze_reason: null,
      },
      { onConflict: "path" },
    )
    .select("id");
  const failed = error
    ? toWriteError(error)
    : (data ?? []).length === 0
      ? new Error(NOTHING_CHANGED)
      : null;
  const logged = await logFreeze(
    "emergency_freeze",
    reason,
    failed?.message ?? null,
  );
  if (failed) throw failed;
  return { logged };
}

/** Lets the price syncs run again from their next time. */
export async function releasePriceSyncs(
  reason: string,
): Promise<{ logged: boolean }> {
  const { data: user } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("engine_freezes")
    .update({
      active: false,
      unfrozen_at: new Date().toISOString(),
      unfrozen_by: user.user?.id ?? null,
      unfreeze_reason: reason,
    })
    .eq("path", PRICE_SYNCS)
    .eq("active", true)
    .select("id");
  // Row security answers a refused update with no row and no error.
  const failed = error
    ? toWriteError(error)
    : (data ?? []).length === 0
      ? new Error(NOTHING_CHANGED)
      : null;
  const logged = await logFreeze(
    "emergency_unfreeze",
    reason,
    failed?.message ?? null,
  );
  if (failed) throw failed;
  return { logged };
}
