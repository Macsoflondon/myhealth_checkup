import { DataTable } from "@/components/os/ui";
import { useFunctionStats } from "@/hooks/os/use-control-figures";
import { CALL_LOG_HINT, CALL_LOG_NOTE } from "@/lib/admin/function-call-logs";
import { formatDateTime, formatInt } from "@/lib/os/format";
import { Link } from "@/lib/router-compat";
import { ReadState } from "./read-state";
import { StatCard } from "./SectionShell";

const ms = (value: number | null): string =>
  value === null ? "–" : `${formatInt(value)} ms`;

/** Calls, failures and timings of each server function, counted in full. */
export function ServerFunctions({
  hours,
  sort,
}: {
  hours: number;
  sort: "failures" | "slowest";
}) {
  const stats = useFunctionStats(hours);
  const period =
    hours === 1
      ? "last hour"
      : hours === 24
        ? "last 24 hours"
        : `last ${hours / 24} days`;
  return (
    <ReadState query={stats} what="The server function log" rows={8}>
      {(functions) => {
        const total = (key: "calls" | "failures" | "refused") =>
          functions.reduce((sum, row) => sum + row[key], 0);
        const failures = total("failures");
        const rows = [...functions].sort((a, b) =>
          sort === "slowest"
            ? (b.p95_ms ?? 0) - (a.p95_ms ?? 0)
            : b.failures - a.failures || b.calls - a.calls,
        );
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <StatCard
                label={`Calls, ${period}`}
                value={formatInt(total("calls"))}
                hint={`To ${formatInt(functions.length)} functions. ${CALL_LOG_HINT}`}
              />
              <StatCard
                label={`Failures, ${period}`}
                value={formatInt(failures)}
                tone={failures > 0 ? "bad" : "good"}
                hint={
                  <Link
                    to="/control/soc-watch?source=edge-function"
                    className="underline underline-offset-2"
                  >
                    See the calls behind it
                  </Link>
                }
              />
              <StatCard
                label={`Refused, ${period}`}
                value={formatInt(total("refused"))}
                hint="Visitors turned away as designed. Not failures."
              />
            </div>
            <DataTable
              emptyText={`No server function was called in the ${period}.`}
              columns={[
                { key: "name", label: "Function" },
                { key: "calls", label: "Calls", align: "right" },
                { key: "failures", label: "Failures", align: "right" },
                { key: "refused", label: "Refused", align: "right" },
                { key: "p50", label: "Typical", align: "right" },
                { key: "p95", label: "Slowest 5%", align: "right" },
                { key: "p99", label: "Slowest 1%", align: "right" },
                { key: "last", label: "Last failure" },
              ]}
              rows={rows.map((row) => ({
                key: row.function_name,
                cells: {
                  name: <span className="break-all">{row.function_name}</span>,
                  calls: formatInt(row.calls),
                  failures: (
                    <span
                      className={
                        row.failures > 0
                          ? "font-semibold text-rose-700 dark:text-rose-400"
                          : undefined
                      }
                    >
                      {formatInt(row.failures)}
                    </span>
                  ),
                  refused: formatInt(row.refused),
                  p50: ms(row.p50_ms),
                  p95: ms(row.p95_ms),
                  p99: ms(row.p99_ms),
                  last: row.last_failure_at ? (
                    <span className="block min-w-40 text-xs">
                      {formatDateTime(row.last_failure_at)}:{" "}
                      <span className="break-words">
                        {row.last_failure ?? "no reason logged"}
                      </span>
                    </span>
                  ) : (
                    "–"
                  ),
                },
              }))}
            />
            <p className="text-xs text-muted-foreground">{CALL_LOG_NOTE}</p>
          </div>
        );
      }}
    </ReadState>
  );
}
