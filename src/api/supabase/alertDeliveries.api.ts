import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { ApiResponse } from "./base";

// alert_deliveries is not in the generated types until its migration is applied.
const db = supabase as unknown as SupabaseClient;

/** One attempt to email an alert (migration 20261229150000_alert_deliveries). */
export interface AlertDelivery {
  id: string;
  created_at: string;
  alert_type: string;
  subject: string;
  /** sent means the email service accepted it, not that it was read. */
  outcome: "sent" | "no_recipient" | "refused" | "failed";
  recipients: number;
  sender: string | null;
  error: string | null;
}

async function recent(limit = 10): Promise<ApiResponse<AlertDelivery[]>> {
  const { data, error } = await db
    .from("alert_deliveries")
    .select(
      "id, created_at, alert_type, subject, outcome, recipients, sender, error",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  return { data: (data as AlertDelivery[] | null) ?? [], error };
}

export const alertDeliveriesApi = { recent };
