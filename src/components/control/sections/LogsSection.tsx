import { useId, useState } from "react";
import {
  fetchLogPage,
  LOG_SOURCES,
  type LogColumn,
  type LogSource,
} from "@/api/supabase/auditTrail.api";
import { DataTable } from "@/components/os/ui";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { usePagedRead, useSettled } from "@/hooks/os/use-paged-read";
import { londonDayStart, nextLondonDayStart } from "@/lib/affiliate/london-day";
import { actionLabel } from "@/lib/admin/change-log-labels";
import { formatDateTimeYear, formatInt } from "@/lib/os/format";
import { networkLabel } from "@/lib/socWatchUtils";
import { OlderButton } from "../older-button";
import { ReadState } from "../read-state";
import { SectionShell } from "../SectionShell";

const ROWS_A_PAGE = 100;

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
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [column, setColumn] = useState<LogColumn>("action");
  const [typed, setTyped] = useState("");
  const text = useSettled(typed).trim();
  const id = useId();
  const backwards = from !== "" && to !== "" && from > to;
  const log = usePagedRead(
    ["control", "log", source, from, to, text ? column : null, text],
    (before) =>
      fetchLogPage({
        source,
        // Days are UK days, as the times in the list are UK times.
        since: from ? londonDayStart(from).toISOString() : undefined,
        until: to ? nextLondonDayStart(to).toISOString() : undefined,
        find: text ? { column, text } : undefined,
        before,
        limit: ROWS_A_PAGE,
      }),
  );
  const filtered = from !== "" || to !== "" || text !== "";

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
          {(
            [
              ["From", from, setFrom],
              ["To", to, setTo],
            ] as const
          ).map(([label, value, set]) => (
            <div key={label}>
              <label htmlFor={`${id}-${label}`} className="text-xs font-medium">
                {label}
              </label>
              <Input
                id={`${id}-${label}`}
                type="date"
                value={value}
                onChange={(e) => set(e.target.value)}
                className="mt-1 h-10 w-40"
              />
            </div>
          ))}
          <div>
            <label htmlFor={`${id}-column`} className="text-xs font-medium">
              Search in
            </label>
            <select
              id={`${id}-column`}
              value={column}
              onChange={(e) => setColumn(e.target.value as LogColumn)}
              className="mt-1 block h-10 rounded border bg-background px-3 text-sm"
            >
              <option value="action">Action</option>
              <option value="target_table">Target</option>
              <option value="target_id">Target name or id</option>
            </select>
          </div>
          <div className="min-w-0 flex-1 basis-52">
            <label htmlFor={`${id}-find`} className="text-xs font-medium">
              Search
            </label>
            <Input
              id={`${id}-find`}
              value={typed}
              maxLength={80}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={
                column === "action"
                  ? "error"
                  : column === "target_table"
                    ? "newsletter-subscribe"
                    : "cleanup-role-audit-log"
              }
              className="mt-1 h-10"
            />
          </div>
        </div>
        {backwards && (
          <p role="alert" className="text-sm text-rose-700">
            The first day is after the last, so nothing can match.
          </p>
        )}
        <ReadState query={log.query} what="The logs" rows={10}>
          {({ total, rows }) => {
            return (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground" role="status">
                  {log.query.isPlaceholderData
                    ? "Reading the rows that match."
                    : `${formatInt(rows.length)} of ${formatInt(Math.max(total, rows.length))} rows listed, newest first.`}
                </p>
                <div className="rounded-xl border bg-card p-3">
                  <DataTable
                    emptyText={
                      filtered
                        ? "No row matches."
                        : "This source has recorded nothing."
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
                    rows={rows.map((row) => ({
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
                        action: (
                          <span title={row.action ?? undefined}>
                            {(row.source === "admin_activity_log" &&
                              row.action &&
                              actionLabel(row.action)) ||
                              (row.action ?? "–")}
                          </span>
                        ),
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
                <OlderButton
                  shown={rows.length}
                  total={total}
                  noun="rows"
                  hasOlder={log.hasOlder}
                  loading={log.loadingOlder}
                  onOlder={log.loadOlder}
                />
              </div>
            );
          }}
        </ReadState>
      </div>
    </SectionShell>
  );
}
