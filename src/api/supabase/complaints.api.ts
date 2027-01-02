/**
 * Complaints and feedback for Crux Control (migration 20270102174320).
 *
 * The table has no grant for a signed-in user, so this function is the only
 * read path. It checks the admin role and the two-step sign-in itself, writes
 * each call to the change log and marks the complaints it returns as seen.
 */
import { supabase } from "@/integrations/supabase/client";
import { toReadError, toWriteError } from "@/lib/admin/read-error";

export interface Complaint {
  id: string;
  reference: string;
  category: string;
  name: string;
  email: string;
  provider_name: string | null;
  order_ref: string | null;
  message: string;
  consent_given_at: string;
  /** When the email to the support mailbox was accepted. Null: it did not go. */
  notified_at: string | null;
  /** When the acknowledgement to the person was accepted. Null: none was sent. */
  acknowledged_at: string | null;
  /** When an admin first had it listed, before this read. Null: new. */
  first_seen_at: string | null;
  created_at: string;
}

export interface ComplaintsList {
  /** Counted over every complaint kept, however many are listed. */
  total: number;
  not_notified: number;
  not_acknowledged: number;
  /** Neither emailed to support nor seen by an admin before this read. */
  untold: number;
  /** Those nobody had been told about first, then the newest. */
  rows: Complaint[];
}

/** How many complaints one read lists, and the most the function gives. */
export const COMPLAINTS_LISTED = 100;
export const COMPLAINTS_LISTED_MOST = 500;

export async function fetchComplaints(
  limit: number = COMPLAINTS_LISTED,
): Promise<ComplaintsList> {
  const { data, error } = await supabase.rpc("admin_consumer_complaints", {
    p_limit: limit,
  });
  if (error) throw toReadError(error);
  if (data === null || data === undefined)
    throw new Error("The database gave an empty answer.");
  return data as unknown as ComplaintsList;
}

/** The shortest reason admin_erase_complaint() takes. */
export const ERASE_REASON_LENGTH = 10;

/**
 * Erases one complaint for good. The database function checks the admin role
 * and the two-step sign-in, refuses a reason that names the person, and
 * records the id and the reason in the change log.
 */
export async function eraseComplaint(
  id: string,
  reason: string,
): Promise<void> {
  const { error } = await supabase.rpc("admin_erase_complaint", {
    p_id: id,
    p_reason: reason,
  });
  if (error) throw toWriteError(error);
}
