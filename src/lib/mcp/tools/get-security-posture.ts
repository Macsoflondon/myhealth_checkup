import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { allRows } from "../../../../supabase/functions/_shared/all-rows";
import { maskPii } from "../shared";
import { runAdminTool } from "../admin-guard";

type Incident = {
  severity: string | null;
  entity: string | null;
  title: string | null;
};

/** Incidents listed one by one. The totals count every one. */
const LISTED = 100;

export default defineTool({
  name: "get_security_posture",
  title: "Get security posture",
  description:
    "Latest security scan snapshot metadata, open SOC incidents by severity, and recent CSP violation counts. No patient data; pseudonymous user IDs included; no secrets. Totals count every row; the 100 most recent open incidents are listed. Incident titles and entities are truncated to 200 characters with IP and email addresses masked.",
  inputSchema: {
    days: z
      .number()
      .int()
      .min(1)
      .max(90)
      .default(7)
      .describe("Lookback window in days for CSP reports."),
  },
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (args, ctx) => {
    return runAdminTool(
      ctx,
      "get_security_posture",
      args,
      async ({ client }) => {
        const since = new Date(
          Date.now() - args.days * 86_400_000,
        ).toISOString();

        const [snapshot, incidents, csp] = await Promise.all([
          client
            .from("security_scan_snapshots")
            .select(
              "id, scanned_at, total_findings, error_count, warn_count, has_diff, added_findings, removed_findings, modified_findings, acknowledged_at",
            )
            .order("scanned_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          allRows<Incident>((from, to) =>
            client
              .from("soc_incidents")
              .select(
                "id, cluster_key, source, entity, severity, status, title, signal_count, first_seen_at, last_seen_at",
              )
              .not("status", "in", "(resolved,suppressed)")
              .order("last_seen_at", { ascending: false })
              .order("id")
              .range(from, to),
          ),
          allRows<{ violated_directive: string | null }>((from, to) =>
            client
              .from("csp_reports")
              .select("id, violated_directive")
              .gte("received_at", since)
              .order("id")
              .range(from, to),
          ),
        ]);
        if (snapshot.error) return { error: snapshot.error.message };

        const bySeverity = new Map<string, number>();
        for (const i of incidents) {
          const key = i.severity ?? "unknown";
          bySeverity.set(key, (bySeverity.get(key) ?? 0) + 1);
        }
        const cspByDirective = new Map<string, number>();
        for (const r of csp) {
          const key = r.violated_directive ?? "unknown";
          cspByDirective.set(key, (cspByDirective.get(key) ?? 0) + 1);
        }

        const snap = snapshot.data as {
          added_findings: unknown;
          removed_findings: unknown;
          modified_findings: unknown;
          [key: string]: unknown;
        } | null;

        return {
          payload: {
            window_days: args.days,
            latest_scan: snap
              ? {
                  scanned_at: snap.scanned_at,
                  total_findings: snap.total_findings,
                  error_count: snap.error_count,
                  warn_count: snap.warn_count,
                  has_diff: snap.has_diff,
                  acknowledged_at: snap.acknowledged_at,
                  added_findings: Array.isArray(snap.added_findings)
                    ? snap.added_findings.length
                    : 0,
                  removed_findings: Array.isArray(snap.removed_findings)
                    ? snap.removed_findings.length
                    : 0,
                  modified_findings: Array.isArray(snap.modified_findings)
                    ? snap.modified_findings.length
                    : 0,
                }
              : null,
            open_incidents_total: incidents.length,
            open_incidents_by_severity: Object.fromEntries(bySeverity),
            open_incidents: incidents.slice(0, LISTED).map((i) => ({
              ...i,
              entity: maskPii(i.entity),
              title: maskPii(i.title),
            })),
            csp_reports_total: csp.length,
            csp_reports_by_directive: Object.fromEntries(
              [...cspByDirective.entries()].sort((a, b) => b[1] - a[1]),
            ),
          },
        };
      },
    );
  },
});
