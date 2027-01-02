/** Audit console: search and export the audit trail from every source. */
import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import {
  AUDIT_SOURCES,
  fetchAuditTrail,
  logAuditExport,
  type AuditSource,
  type LogRow,
} from "@/api/supabase/auditTrail.api";
import { ReadState } from "@/components/control/read-state";
import { DataTable } from "@/components/os/ui";
import { Badge } from "@/components/ui/badge";
import { BusyButton } from "@/components/control/busy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/admin/read-error";
import { downloadCsv, namedColumns, toCsv } from "@/lib/os/csv";
import { formatDateTimeYear, formatInt } from "@/lib/os/format";
import { networkLabel } from "@/lib/socWatchUtils";

const SOURCE_LABEL: Record<AuditSource, string> = {
  audit_logs: "Data changes",
  admin_activity_log: "Admin actions",
  role_audit_log: "Role changes",
  protected_call_log: "Protected calls",
  csp_reports: "Blocked by the browser",
};
const WINDOWS = [
  { hours: 1, label: "Last hour" },
  { hours: 24, label: "Last 24 hours" },
  { hours: 168, label: "Last 7 days" },
  { hours: 720, label: "Last 30 days" },
] as const;
const PAGE = 100;

const target = (row: LogRow): string =>
  [row.target_table, row.target_id].filter(Boolean).join(": ");

function save(rows: readonly LogRow[], name: string): void {
  const csv = toCsv(
    rows.map((row) => ({
      time_utc: row.event_time,
      source: row.source,
      actor: row.actor_id,
      action: row.action,
      target: target(row),
      class: row.severity,
      ip: row.ip_address,
      detail: row.payload,
    })),
    namedColumns([
      "time_utc",
      "source",
      "actor",
      "action",
      "target",
      "class",
      "ip",
      "detail",
    ]),
  );
  downloadCsv(name, csv);
}

export default function AdminAuditConsolePage() {
  const [source, setSource] = useState<AuditSource | "all">("all");
  const [hours, setHours] = useState<number>(24);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [saving, setSaving] = useState(false);
  const id = useId();
  const trail = useQuery({
    queryKey: ["control", "audit-trail", source, hours],
    queryFn: () => fetchAuditTrail(source, hours),
  });
  const needle = search.trim().toLowerCase();

  // The change log has its row before the file exists: no copy of the trail is
  // taken without one, also when this tab closes.
  const download = async (rows: readonly LogRow[]) => {
    if (saving) return;
    setSaving(true);
    try {
      await logAuditExport(`${source}/${hours}h`, {
        rows_exported: rows.length,
        filter_search: search.trim() || null,
      });
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      save(rows, `audit-${source}-${hours}h-${stamp}.csv`);
    } catch (error) {
      toast.error("No file was saved: the change log could not record it", {
        description: errorText(error),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`${id}-source`} className="text-xs font-medium">
            Source
          </label>
          <select
            id={`${id}-source`}
            value={source}
            onChange={(e) => setSource(e.target.value as AuditSource | "all")}
            className="mt-1 block h-10 rounded border bg-background px-3 text-sm"
          >
            <option value="all">All sources</option>
            {AUDIT_SOURCES.map((name) => (
              <option key={name} value={name}>
                {SOURCE_LABEL[name]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-window`} className="text-xs font-medium">
            Period
          </label>
          <select
            id={`${id}-window`}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="mt-1 block h-10 rounded border bg-background px-3 text-sm"
          >
            {WINDOWS.map((option) => (
              <option key={option.hours} value={option.hours}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 flex-1 basis-52">
          <label htmlFor={`${id}-search`} className="text-xs font-medium">
            Search action, target, actor, IP or detail
          </label>
          <Input
            id={`${id}-search`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="mt-1 h-10"
          />
        </div>
      </div>
      <ReadState query={trail} what="The audit trail" rows={8}>
        {({ totals, rows }) => {
          const matching = needle
            ? rows.filter((row) =>
                JSON.stringify(row).toLowerCase().includes(needle),
              )
            : rows;
          const cut = AUDIT_SOURCES.filter(
            (name) =>
              (totals[name] ?? 0) >
              rows.filter((row) => row.source === name).length,
          );
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {AUDIT_SOURCES.filter((name) => totals[name] !== undefined).map(
                  (name) => (
                    <Badge key={name} variant="outline">
                      {SOURCE_LABEL[name]}: {formatInt(totals[name])}
                    </Badge>
                  ),
                )}
                <span
                  role="status"
                  className="text-sm text-muted-foreground sm:ml-auto"
                >
                  {Math.min(limit, matching.length)} of {matching.length} shown
                </span>
                <BusyButton
                  size="sm"
                  variant="outline"
                  className="h-10"
                  busy={saving}
                  busyText="Recording the download"
                  disabled={matching.length === 0}
                  onClick={() => void download(matching)}
                >
                  <Download aria-hidden /> Download {matching.length} rows
                </BusyButton>
              </div>
              {cut.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Only the newest 500 rows are read for{" "}
                  {cut
                    .map((name) => SOURCE_LABEL[name].toLowerCase())
                    .join(", ")}
                  . Pick a shorter period to read the rest.
                </p>
              )}
              <div className="rounded-xl border bg-card p-3">
                <DataTable
                  emptyText={
                    rows.length === 0
                      ? "Nothing was recorded in this period."
                      : cut.length > 0
                        ? "No row that was read matches. Older rows of this period were not searched. System logs searches every row."
                        : "No row matches this search."
                  }
                  columns={[
                    { key: "when", label: "When" },
                    { key: "source", label: "Source" },
                    { key: "actor", label: "Actor" },
                    { key: "action", label: "Action and detail" },
                    { key: "target", label: "Target" },
                    { key: "ip", label: "Address or network" },
                  ]}
                  rows={matching.slice(0, limit).map((row) => ({
                    key: `${row.source}:${row.id}`,
                    cells: {
                      when: (
                        <span className="whitespace-nowrap text-xs">
                          {formatDateTimeYear(row.event_time)}
                        </span>
                      ),
                      source: (
                        <span className="text-xs">
                          {SOURCE_LABEL[row.source as AuditSource] ??
                            row.source}
                        </span>
                      ),
                      actor: (
                        <code className="text-xs">
                          {row.actor_id?.slice(0, 8) ?? "–"}
                        </code>
                      ),
                      action: (
                        <details className="min-w-40">
                          <summary className="cursor-pointer">
                            {row.action ?? "–"}
                          </summary>
                          <pre className="mt-1 max-h-64 max-w-md overflow-auto whitespace-pre-wrap break-all rounded bg-muted/40 p-2 text-xs">
                            {JSON.stringify(row.payload ?? {}, null, 2)}
                          </pre>
                        </details>
                      ),
                      target: (
                        <span className="break-all text-xs">
                          {target(row) || "–"}
                        </span>
                      ),
                      ip: (
                        <code className="text-xs">
                          {networkLabel(row.ip_address)}
                        </code>
                      ),
                    },
                  }))}
                />
              </div>
              {matching.length > limit && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setLimit((shown) => shown + PAGE)}
                >
                  Show {Math.min(PAGE, matching.length - limit)} more
                </Button>
              )}
            </div>
          );
        }}
      </ReadState>
    </div>
  );
}
