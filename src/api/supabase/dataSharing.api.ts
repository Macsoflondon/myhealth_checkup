import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";

export const GRANT_STATUSES = [
  "active",
  "revoked",
  "expired",
  "consumed",
] as const;

export interface SharingGrant {
  id: string;
  user_id: string;
  recipient_email: string;
  recipient_org: string | null;
  purpose: string;
  status: string;
  granted_at: string;
  expires_at: string;
  last_accessed_at: string | null;
  access_count: number;
  revoked_reason: string | null;
}

const NEWEST = 500;

/**
 * The stored status becomes "expired" only when somebody opens the link after
 * its last day, so the date decides here, as it does when a link is opened.
 */
const statusNow = (grant: SharingGrant, now: number): string =>
  grant.status === "active" && Date.parse(grant.expires_at) < now
    ? "expired"
    : grant.status;

/** The newest grants of any status, and how many there are. */
export async function fetchSharingGrants(): Promise<{
  total: number;
  rows: SharingGrant[];
}> {
  const { data, error, count } = await supabase
    .from("data_sharing_grants")
    .select(
      "id, user_id, recipient_email, recipient_org, purpose, status, granted_at, expires_at, last_accessed_at, access_count, revoked_reason",
      { count: "exact" },
    )
    .order("granted_at", { ascending: false })
    .limit(NEWEST);
  if (error) throw toReadError(error);
  const now = Date.now();
  const rows = ((data ?? []) as SharingGrant[]).map((grant) => ({
    ...grant,
    status: statusNow(grant, now),
  }));
  return { total: count ?? rows.length, rows };
}
