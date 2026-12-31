/** Alerts the price syncs, link check and clean-up jobs raise. */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toReadError } from "@/lib/admin/read-error";

export type AlertRow = Pick<
  Database["public"]["Tables"]["scraper_alerts"]["Row"],
  | "id"
  | "provider_id"
  | "alert_type"
  | "severity"
  | "message"
  | "current_count"
  | "previous_count"
  | "expected_min"
  | "acknowledged"
  | "created_at"
>;

export interface Alerts {
  /** Every alert nobody has acknowledged, however many are listed. */
  openTotal: number;
  /** Open alerts that are critical or high. */
  urgentTotal: number;
  /** The newest 200 open alerts. */
  open: AlertRow[];
  /** The newest 50 that were acknowledged. */
  closed: AlertRow[];
}

const COLUMNS =
  "id, provider_id, alert_type, severity, message, current_count, previous_count, expected_min, acknowledged, created_at";

export async function fetchAlerts(): Promise<Alerts> {
  const newest = { ascending: false };
  const [open, urgent, closed] = await Promise.all([
    supabase
      .from("scraper_alerts")
      .select(COLUMNS, { count: "exact" })
      .eq("acknowledged", false)
      .order("created_at", newest)
      .limit(200),
    supabase
      .from("scraper_alerts")
      .select("id", { count: "exact", head: true })
      .eq("acknowledged", false)
      .in("severity", ["critical", "high"]),
    supabase
      .from("scraper_alerts")
      .select(COLUMNS)
      .eq("acknowledged", true)
      .order("created_at", newest)
      .limit(50),
  ]);
  const error = open.error ?? urgent.error ?? closed.error;
  if (error) throw toReadError(error);
  return {
    openTotal: open.count ?? (open.data ?? []).length,
    urgentTotal: urgent.count ?? 0,
    open: open.data ?? [],
    closed: closed.data ?? [],
  };
}

/**
 * Acknowledges an alert, or reopens it. The database function checks the
 * admin role and two-step sign-in, writes the three acknowledge columns and
 * records the change in the change log. A session cannot update an alert
 * itself. An alert already in the state asked for is left as it is.
 */
export async function setAlertAcknowledged(
  id: string,
  acknowledged: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("admin_acknowledge_alert", {
    p_id: id,
    p_on: acknowledged,
  });
  if (!error) return;
  // The function refuses a session without the admin role or two-step sign-in.
  if (error.code === "42501")
    throw new Error(
      "The database refused this change. Sign in again with your two-step code.",
    );
  throw toReadError(error);
}
