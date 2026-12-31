import { useId, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  fetchLog,
  LOG_SOURCES,
  type LogSource,
} from "@/api/supabase/auditTrail.api";
import { DataTable } from "@/components/os/ui";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatDateTimeYear, formatInt } from "@/lib/os/format";
import { networkLabel } from "@/lib/socWatchUtils";
import { ReadState } from "../read-state";
import { SectionShell } from "../SectionShell";

const NEWEST = 300;

const SOURCE_LABELS: Record<LogSource, string> = {
  audit_logs: "Data changes",
  role_audit_log: "Role changes",
  admin_activity_log: "Admin actions",
  edge_function_logs: "Server functions",
  protected_call_log: "Protected calls",
  csp_reports: "Blocked by the browser",
  cron_run_log: "Clean-up jobs",
  ai_operation_logs: "AI calls",
};

/** C0 to C4: how sensitive a row is, not how bad. */
const CLASS_TONE: Record<string, string> = {
  C0: "bg-muted text-muted-foreground",
  C1: "bg-emerald-500/10 text-emerald-700",
  C2: "bg-amber-500/10 text-amber-800",
  C3: "bg-orange-500/10 text-orange-800",
  C4: "bg-red-500/10 text-red-800",
};

export default function LogsSection() {
  const [source, setSource] = useState<LogSource | "all">("all");
  const [query, setQuery] = useState("");
  const id = useId();
  const log = useQuery({
    queryKey: ["control", "log", source],
    queryFn: () => fetchLog({ source, limit: NEWEST }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const needle = query.trim().toLowerCase();

  return (
    <SectionShell title="System logs">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor={`${id}-source`} className="text-xs font-medium">
              Source
            </label>
            <select
              id={`${id}-source`}
              value={source}
              onChange={(e) => setSource(e.target.value as LogSource | "all")}
              className="mt-1 block h-10 rounded border bg-background px-3 text-sm"
            >
              <option value="all">All sources</option>
              {LOG_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0 flex-1 basis-52">
            <label htmlFor={`${id}-find`} className="text-xs font-medium">
              Find in the rows listed here
            </label>
            <Input
              id={`${id}-find`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="mt-1 h-10"
            />
          </div>
        </div>
        <ReadState query={log} what="The logs" rows={10}>
          {({ total, rows }) => {
            const listed = needle
              ? rows.filter((row) =>
                  JSON.stringify(row).toLowerCase().includes(needle),
                )
              : rows;
            return (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground" role="status">
                  {listed.length} shown.{" "}
                  {total > rows.length
                    ? `The newest ${formatInt(rows.length)} of ${formatInt(total)} rows are read.`
                    : `All ${formatInt(total)} rows are read.`}
                </p>
                <div className="rounded-xl border bg-card p-3">
                  <DataTable
                    emptyText={
                      rows.length === 0
                        ? "This source has recorded nothing."
                        : "No row listed here matches."
                    }
                    columns={[
                      { key: "when", label: "When" },
                      { key: "source", label: "Source" },
                      { key: "class", label: "Class" },
                      { key: "action", label: "Action" },
                      { key: "target", label: "Target" },
                      { key: "actor", label: "Actor" },
                      { key: "ip", label: "Address or network" },
                    ]}
                    rows={listed.map((row) => ({
                      key: `${row.source}:${row.id}`,
                      cells: {
                        when: (
                          <span className="whitespace-nowrap text-xs">
                            {formatDateTimeYear(row.event_time)}
                          </span>
                        ),
                        source: (
                          <span className="text-xs">
                            {SOURCE_LABELS[row.source as LogSource] ??
                              row.source}
                          </span>
                        ),
                        class: row.severity ? (
                          <Badge
                            variant="secondary"
                            className={CLASS_TONE[row.severity]}
                          >
                            {row.severity}
                          </Badge>
                        ) : (
                          "–"
                        ),
                        action: row.action ?? "–",
                        target: (
                          <span className="break-all text-xs">
                            {row.target_table}
                            {row.target_id
                              ? `: ${row.target_id.slice(0, 40)}`
                              : ""}
                          </span>
                        ),
                        actor: (
                          <code className="text-xs">
                            {row.actor_id?.slice(0, 8) ?? "–"}
                          </code>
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
              </div>
            );
          }}
        </ReadState>
      </div>
    </SectionShell>
  );
}
