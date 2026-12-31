/** Alerts the price syncs, link check and clean-up jobs raise. */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  olderRows,
  toPage,
  type Cursor,
  type Page,
} from "@/api/supabase/older-rows";
import { toReadError, toWriteError } from "@/lib/admin/read-error";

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

export interface AlertTotals {
  /** Every alert nobody has acknowledged, however many are listed. */
  openTotal: number;
  /** Open alerts that are critical or high. */
  urgentTotal: number;
}

const COLUMNS =
  "id, provider_id, alert_type, severity, message, current_count, previous_count, expected_min, acknowledged, created_at";

/** Counted in the database. */
export async function fetchAlertTotals(): Promise<AlertTotals> {
  const count = () =>
    supabase
      .from("scraper_alerts")
      .select("id", { count: "exact", head: true })
      .eq("acknowledged", false);
  const [open, urgent] = await Promise.all([
    count(),
    count().in("severity", ["critical", "high"]),
  ]);
  const error = open.error ?? urgent.error;
  if (error) throw toReadError(error);
  return { openTotal: open.count ?? 0, urgentTotal: urgent.count ?? 0 };
}

/** One page of the open alerts, or of the acknowledged ones, newest first. */
export async function fetchAlertPage(
  acknowledged: boolean,
  before: Cursor | null,
  limit: number,
): Promise<Page<AlertRow>> {
  const { data, error, count } = await olderRows(
    supabase
      .from("scraper_alerts")
      .select(COLUMNS, before ? undefined : { count: "exact" })
      .eq("acknowledged", acknowledged),
    "created_at",
    before,
    limit,
  );
  if (error) throw toReadError(error);
  return toPage<AlertRow>(data ?? [], count, limit, (row) => row.created_at);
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
  if (error) throw toWriteError(error);
}
