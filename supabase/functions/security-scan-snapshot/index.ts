/**
 * security-scan-snapshot
 * ----------------------
 * Runs a deterministic in-database security scan, snapshots the findings,
 * and computes a diff (added / removed / modified) against the previous
 * snapshot. Called every 15 minutes by pg_cron and by admins from the security
 * diff dashboard.
 *
 * Findings (rules in ./findings.ts, facts from public.security_scan_facts()):
 *   - tables in `public` without RLS enabled                       (ERROR)
 *   - storage buckets that are public, except the kit pictures     (ERROR)
 *   - tables with RLS enabled but ZERO policies                    (WARN)
 *   - SECURITY DEFINER functions without a fixed `search_path`     (WARN)
 *
 * A scan that cannot read those facts answers 500 and stores nothing: until
 * 29/12/2026 two of the checks failed on every run and showed as no findings.
 * A new ERROR is emailed as rls_failure.
 *
 * Auth: the service role, or an active admin with two-step sign-in.
 * Writes go through SERVICE_ROLE; RLS blocks all client inserts.
 */

import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { verifyAdminCaller } from "../_shared/admin-access.ts";
import {
  safeErrorMessage,
  withInvocationLog,
} from "../_shared/invocation-log.ts";
import {
  authAdminProbe,
  isServiceRoleCaller,
} from "../_shared/service-role-auth.ts";
import { type Finding, findingsFrom } from "./findings.ts";

/** Emails the new open doors. The scan stands whether or not the email goes. */
async function emailNewErrors(
  supabaseUrl: string,
  serviceKey: string,
  errors: readonly Finding[],
): Promise<void> {
  try {
    const response = await fetch(
      `${supabaseUrl}/functions/v1/security-alert-notify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({
          alert_type: "rls_failure",
          subject: `[MHC] Access rule check failed: ${errors.length === 1 ? errors[0]?.title : `${errors.length} new findings`}`,
          lines: errors.map((finding) => `${finding.title}. ${finding.detail}`),
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    await response.body?.cancel();
    if (!response.ok)
      console.error("access rule email failed:", response.status);
  } catch (error) {
    console.error("access rule email failed:", safeErrorMessage(error));
  }
}

Deno.serve(
  withAdminCors(
    withInvocationLog("security-scan-snapshot", async (req) => {
      try {
        const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
        const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

        const authHeader = req.headers.get("Authorization") ?? "";
        if (
          !(await isServiceRoleCaller(
            authHeader,
            SERVICE_ROLE,
            authAdminProbe(SUPABASE_URL),
          ))
        ) {
          const refusal = await verifyAdminCaller(authHeader);
          if (refusal) return json({ error: refusal.error }, refusal.status);
        }

        const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

        const { data: facts, error: factsError } = await admin.rpc(
          "security_scan_facts",
        );
        const findings = factsError ? null : findingsFrom(facts);
        if (!findings) {
          console.error("security scan facts unavailable", factsError?.code);
          return json({ error: "The access rules could not be read." }, 500);
        }

        const errorCount = findings.filter((f) => f.level === "error").length;
        const warnCount = findings.filter((f) => f.level === "warn").length;

        // ---- Diff against previous snapshot ---------------------------------
        const { data: previous, error: previousError } = await admin
          .from("security_scan_snapshots")
          .select("findings")
          .order("scanned_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        // Without it every finding would look new.
        if (previousError) throw previousError;

        const prevFindings: Finding[] = (previous?.findings as Finding[]) ?? [];
        const prevByKey = new Map(prevFindings.map((f) => [f.key, f]));
        const currByKey = new Map(findings.map((f) => [f.key, f]));

        const added: Finding[] = findings.filter((f) => !prevByKey.has(f.key));
        const removed: Finding[] = prevFindings.filter(
          (f) => !currByKey.has(f.key),
        );
        const modified: Array<{
          key: string;
          before: Finding;
          after: Finding;
        }> = [];

        for (const [key, curr] of currByKey) {
          const prev = prevByKey.get(key);
          if (!prev) continue;
          if (
            prev.level !== curr.level ||
            prev.title !== curr.title ||
            prev.detail !== curr.detail
          ) {
            modified.push({ key, before: prev, after: curr });
          }
        }

        const hasDiff =
          added.length > 0 || removed.length > 0 || modified.length > 0;

        // ---- Persist snapshot -----------------------------------------------
        const { data: inserted, error: insertErr } = await admin
          .from("security_scan_snapshots")
          .insert({
            total_findings: findings.length,
            error_count: errorCount,
            warn_count: warnCount,
            findings,
            added_findings: added,
            removed_findings: removed,
            modified_findings: modified,
            has_diff: hasDiff,
          })
          .select("id, scanned_at")
          .single();

        if (insertErr) throw insertErr;

        const opened = added.filter((finding) => finding.level === "error");
        if (opened.length > 0)
          await emailNewErrors(SUPABASE_URL, SERVICE_ROLE, opened);

        return json(
          {
            snapshot_id: inserted!.id,
            scanned_at: inserted!.scanned_at,
            total_findings: findings.length,
            error_count: errorCount,
            warn_count: warnCount,
            diff: {
              has_diff: hasDiff,
              added_count: added.length,
              removed_count: removed.length,
              modified_count: modified.length,
            },
          },
          200,
        );
      } catch (err) {
        console.error("security-scan-snapshot error:", safeErrorMessage(err));
        return json({ error: "Internal server error" }, 500);
      }
    }),
  ),
);

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
