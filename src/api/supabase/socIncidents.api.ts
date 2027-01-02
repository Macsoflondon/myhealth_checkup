import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { edgeInvoke } from "@/lib/edgeInvoke";
import { toReadError, toWriteError } from "@/lib/admin/read-error";
import type { ApiResponse } from "./base";

type IncidentRow = Database["public"]["Tables"]["soc_incidents"]["Row"];
type IncidentEventRow =
  Database["public"]["Tables"]["soc_incident_events"]["Row"];

export type SocIncidentStatus =
  "open" | "acknowledged" | "resolved" | "suppressed";
export type SocIncidentSeverity =
  "critical" | "high" | "medium" | "low" | "info";

interface SocIncidentListFilters {
  status?: SocIncidentStatus[];
  severity?: SocIncidentSeverity[];
  source?: string[];
  limit?: number;
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

async function list(
  filters: SocIncidentListFilters = {},
): Promise<ApiResponse<IncidentRow[]>> {
  let query = supabase
    .from("soc_incidents")
    .select("*", { count: "exact" })
    .order("last_seen_at", { ascending: false })
    .limit(filters.limit ?? 200);

  if (filters.status && filters.status.length)
    query = query.in("status", filters.status);
  if (filters.severity && filters.severity.length)
    query = query.in("severity", filters.severity);
  if (filters.source && filters.source.length)
    query = query.in("source", filters.source);

  const { data, error, count } = await query;
  return { data: data ?? null, error, count };
}

/** How many incidents of one source and severity are open or acknowledged. */
export interface SocIncidentCount {
  source: string;
  severity: string;
  incidents: number;
}

/** Counted in the database, so the 200 rows of a list never pass for all. */
async function activeCounts(): Promise<SocIncidentCount[]> {
  const { data, error } = await supabase.rpc("admin_soc_incident_counts");
  if (error) throw toReadError(error);
  return data ?? [];
}

async function getEvents(
  incidentId: string,
): Promise<ApiResponse<IncidentEventRow[]>> {
  const { data, error } = await supabase
    .from("soc_incident_events")
    .select("*")
    .eq("incident_id", incidentId)
    .order("created_at", { ascending: false })
    .limit(100);
  return { data: data ?? null, error };
}

/**
 * Changes an incident and adds the line to its history, in one step in the
 * database, which refuses a change that no longer fits the incident.
 */
async function change(
  incidentId: string,
  kind: "acknowledged" | "assigned" | "unassigned" | "resolved" | "reopened",
  note?: string,
): Promise<ApiResponse<null>> {
  const { error } = await supabase.rpc("admin_change_incident", {
    p_id: incidentId,
    p_change: kind,
    ...(note === undefined ? {} : { p_note: note.trim() }),
  });
  return { data: null, error: error && toWriteError(error) };
}

const acknowledge = (incidentId: string) => change(incidentId, "acknowledged");
const assignToSelf = (incidentId: string) => change(incidentId, "assigned");
const unassign = (incidentId: string) => change(incidentId, "unassigned");
const resolve = (incidentId: string, note: string) =>
  change(incidentId, "resolved", note);
const reopen = (incidentId: string, reason: string) =>
  change(incidentId, "reopened", reason);

async function addNote(
  incidentId: string,
  note: string,
): Promise<ApiResponse<IncidentEventRow>> {
  const trimmed = note.trim();
  if (trimmed.length < 1)
    return { data: null, error: new Error("Note cannot be empty") };
  const actor = await currentUserId();
  if (!actor) return { data: null, error: new Error("Not authenticated") };
  const detail: Json = { note: trimmed };
  const { data, error } = await supabase
    .from("soc_incident_events")
    .insert({
      incident_id: incidentId,
      actor_id: actor,
      event_type: "note",
      detail,
    })
    .select()
    .single();

  return { data: data ?? null, error: error && toWriteError(error) };
}

interface ClusterResult {
  incidents_created: number;
  incidents_updated: number;
  incidents_auto_resolved?: number;
  signals_scanned: number;
}

/** Runs the grouping job that also runs every five minutes. */
const triggerCluster = (): Promise<ClusterResult> =>
  edgeInvoke<ClusterResult>("soc-cluster", {});

export type SocReversibleAction =
  | "acknowledge_scraper_alerts_for_entity"
  | "resolve_operational_alerts_for_entity"
  | "reverse_acknowledge_scraper_alerts_for_entity"
  | "reverse_resolve_operational_alerts_for_entity";

const executeAction = (
  incidentId: string,
  action: SocReversibleAction,
): Promise<{ affected: number }> =>
  edgeInvoke<{ affected: number }>("soc-action", {
    incident_id: incidentId,
    action,
  });

export type { IncidentRow as SocIncident };

export const socIncidentsApi = {
  list,
  activeCounts,
  getEvents,
  acknowledge,
  assignToSelf,
  unassign,
  resolve,
  reopen,
  addNote,
  triggerCluster,
  executeAction,
};
