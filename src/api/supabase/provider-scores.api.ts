import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { toReadError, toWriteError } from "@/lib/admin/read-error";

// Not in the generated types until the review listings change is applied. Both
// functions check the admin role and the two-step sign-in themselves.
const db = supabase as unknown as SupabaseClient;

export interface ProviderScoreRow {
  provider_id: string;
  source: string | null;
  rating: number | null;
  listing_url: string | null;
  checked_at: string | null;
  last_attempt_at: string | null;
  last_status: string | null;
  /** Why the last check gave no score. */
  last_error: string | null;
  /** When an admin took the score off the site. */
  hidden_at: string | null;
  hidden_reason: string | null;
}

export async function fetchProviderScores(): Promise<ProviderScoreRow[]> {
  const { data, error } = await db.rpc("admin_provider_scores");
  if (error) throw toReadError(error);
  return (data ?? []) as ProviderScoreRow[];
}

export interface ProviderScoreChange {
  providerId: string;
  hidden: boolean;
  reason: string;
}

/** Takes one provider's score off the site, or puts it back. Logged. */
export async function setProviderScoreHidden({
  providerId,
  hidden,
  reason,
}: ProviderScoreChange): Promise<void> {
  const { error } = await db.rpc("admin_set_provider_score_hidden", {
    p_provider_id: providerId,
    p_hidden: hidden,
    p_reason: reason,
  });
  // The database's own sentence says why a change was refused. Before the
  // review listings change is applied, the function is not there yet.
  if (error) throw toWriteError(error);
}
