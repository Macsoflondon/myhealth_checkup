/**
 * Everything held under one person's email address, for a request to erase it
 * (migration *_admin_erase_person.sql). Both database functions check the
 * admin role and the two-step sign-in, and leave a line in the change log that
 * never holds the address.
 */
import { supabase } from "@/integrations/supabase/client";
import { toReadError, toWriteError } from "@/lib/admin/read-error";

export interface PersonData {
  /** Rows in each table that holds any. */
  held: Record<string, number>;
  /** "staff" is an administrator's or moderator's account: never erased here. */
  account: "none" | "member" | "staff";
  /** The address is on the alert list, which Alert routing manages. */
  alert_recipient: boolean;
  /** After an erasure: uploaded files the hourly job has still to delete. */
  files_waiting?: number;
}

export interface Person {
  email: string;
  /** The id the test finder keeps in one browser tab. Empty when not given. */
  session: string;
}

/** What each table holds, in an admin's words. */
export const HELD_LABELS: Record<string, string> = {
  ai_operation_logs: "Records of AI requests",
  audit_logs: "Copies of the person's rows in the audit trail",
  consumer_complaints: "Complaints and feedback",
  data_sharing_grants: "Records shared by or with the person",
  fhir_export_jobs: "Health record exports",
  funnel_events: "Test finder steps",
  landing_signups: "Landing page sign-ups",
  newsletter_subscribers: "Newsletter address",
  notification_channel_preferences: "Notification choices",
  notification_events: "Notifications sent",
  orders: "Orders",
  organisation_members: "Organisation memberships",
  recommendation_history: "Saved recommendations",
  revenue_events: "Commissions, kept without the person's ids",
  sign_in_log: "Lines in the sign-in log",
  user_events: "Page events",
  user_sessions: "Visits",
};

const answer = (data: unknown): PersonData => {
  if (data === null || data === undefined)
    throw new Error("The database gave an empty answer.");
  return data as PersonData;
};

/** Counts what is held. Changes nothing but the change log. */
export async function findPersonData(person: Person): Promise<PersonData> {
  const { data, error } = await supabase.rpc("admin_person_data", {
    p_email: person.email,
    p_session: person.session,
  });
  if (error) throw toReadError(error);
  return answer(data);
}

/** Erases it for good, in one transaction. */
export async function erasePersonData(
  person: Person,
  reason: string,
): Promise<PersonData> {
  const { data, error } = await supabase.rpc("admin_erase_person", {
    p_email: person.email,
    p_session: person.session,
    p_reason: reason,
  });
  if (error) throw toWriteError(error);
  return answer(data);
}
