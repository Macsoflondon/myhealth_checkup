import { supabase } from "@/integrations/supabase/client";
import { toReadError, toWriteError } from "@/lib/admin/read-error";

export interface Finding {
  key: string;
  level: "error" | "warn";
  category: string;
  title: string;
  detail: string;
}

export interface SecurityScan {
  id: string;
  scanned_at: string;
  total_findings: number;
  error_count: number;
  warn_count: number;
  findings: Finding[];
  added_findings: Finding[];
  removed_findings: Finding[];
  modified_findings: { key: string; before: Finding; after: Finding }[];
  has_diff: boolean;
  acknowledged_at: string | null;
}

export interface SecurityScans {
  /** The newest 25. A scan runs every 15 minutes, so they cover six hours. */
  latest: SecurityScan[];
  /** Changes nobody has reviewed, of any age, newest first. */
  toReview: SecurityScan[];
  toReviewTotal: number;
}

const COLUMNS =
  "id, scanned_at, total_findings, error_count, warn_count, findings, added_findings, removed_findings, modified_findings, has_diff, acknowledged_at";

export async function fetchSecurityScans(): Promise<SecurityScans> {
  const newest = { ascending: false };
  const [latest, toReview] = await Promise.all([
    supabase
      .from("security_scan_snapshots")
      .select(COLUMNS)
      .order("scanned_at", newest)
      .limit(25),
    supabase
      .from("security_scan_snapshots")
      .select(COLUMNS, { count: "exact" })
      .eq("has_diff", true)
      .is("acknowledged_at", null)
      .order("scanned_at", newest)
      .limit(50),
  ]);
  const error = latest.error ?? toReview.error;
  if (error) throw toReadError(error);
  const rows = (data: unknown): SecurityScan[] =>
    (data ?? []) as SecurityScan[];
  return {
    latest: rows(latest.data),
    toReview: rows(toReview.data),
    toReviewTotal: toReview.count ?? rows(toReview.data).length,
  };
}

export async function acknowledgeScan(id: string): Promise<void> {
  const { data: user } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("security_scan_snapshots")
    .update({
      acknowledged_at: new Date().toISOString(),
      acknowledged_by: user.user?.id ?? null,
    })
    .eq("id", id)
    .select("id");
  if (error) throw toWriteError(error);
  // Row security answers a refused update with no rows and no error.
  if ((data ?? []).length === 0)
    throw new Error("Nothing changed. Sign in again with your two-step code.");
}
