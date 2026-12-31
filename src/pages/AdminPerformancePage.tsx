import { useId, useState } from "react";
import { ReadState } from "@/components/control/read-state";
import { ScheduledJobs } from "@/components/control/scheduled-jobs";
import { ServerFunctions } from "@/components/control/server-functions";
import { DataTable, Panel } from "@/components/os/ui";
import { useWebVitals } from "@/hooks/os/use-control-figures";
import { formatVital } from "@/lib/admin/web-vital";
import { formatInt } from "@/lib/os/format";

const WINDOWS = [
  { hours: 1, label: "Last hour" },
  { hours: 24, label: "Last 24 hours" },
  { hours: 168, label: "Last 7 days" },
] as const;

export default function AdminPerformancePage() {
  const [hours, setHours] = useState<number>(24);
  // Page speed is summarised by whole days, so an hour shows a day.
  const days = hours === 168 ? 7 : 1;
  const vitals = useWebVitals(days);
  const id = useId();
  const vitalsPeriod = days === 7 ? "last 7 days" : "last 24 hours";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          Period
        </label>
        <select
          id={id}
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="h-10 rounded border bg-background px-3 text-sm"
        >
          {WINDOWS.map((option) => (
            <option key={option.hours} value={option.hours}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <Panel title="Server functions, slowest first">
        <ServerFunctions hours={hours} sort="slowest" />
      </Panel>

      <Panel
        title={`Page speed for visitors, ${vitalsPeriod}`}
        subtitle="Measured in visitors' browsers (Core Web Vitals). Each page has up to six measures. This lists the 40 measures with the most poor loads among the 40 busiest pages."
      >
        <ReadState query={vitals} what="Page speed">
          {(summary) => (
            <div className="space-y-3">
              <p className="text-sm">
                {formatInt(summary.totalSamples)} measurements
              </p>
              <DataTable
                emptyText={`No page speed was measured in the ${vitalsPeriod}.`}
                columns={[
                  { key: "metric", label: "Measure" },
                  { key: "route", label: "Page" },
                  { key: "samples", label: "Measurements", align: "right" },
                  {
                    key: "p75",
                    label: "3 in 4 are faster than",
                    align: "right",
                  },
                  { key: "poor", label: "Poor", align: "right" },
                ]}
                rows={summary.rows.slice(0, 40).map((row) => ({
                  key: `${row.metric}:${row.route}`,
                  cells: {
                    metric: row.metric,
                    route: <span className="break-all">{row.route}</span>,
                    samples: formatInt(row.samples),
                    p75: formatVital(row.metric, row.p75),
                    poor: formatInt(row.poor),
                  },
                }))}
              />
            </div>
          )}
        </ReadState>
      </Panel>

      <Panel title="Scheduled jobs, slowest first, last 24 hours">
        <ScheduledJobs sort="slowest" />
      </Panel>
    </div>
  );
}
