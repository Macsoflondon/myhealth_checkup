import { DataTable, StatusPill } from "@/components/os/ui";
import {
  useCronOverview,
  usePlatformHealth,
} from "@/hooks/os/use-control-figures";
import { jobStatus } from "@/lib/admin/job-status";
import { errorText } from "@/lib/admin/read-error";
import { formatDateTime, formatInt } from "@/lib/os/format";
import { ReadState } from "./read-state";
import { StatCard } from "./SectionShell";

const RANK = { error: 0, warn: 1, idle: 2, ok: 3 } as const;

/** Every scheduled job with what it really did, not only whether it started. */
export function ScheduledJobs({
  sort = "problems",
  summary = false,
}: {
  sort?: "problems" | "slowest";
  /** Adds the totals above the table. */
  summary?: boolean;
}) {
  const overview = useCronOverview();
  const health = usePlatformHealth();
  return (
    <ReadState query={overview} what="The scheduled jobs" rows={8}>
      {(jobs) => {
        const rows = jobs
          .map((job) => ({
            job,
            status: jobStatus(job, health.data?.checks),
          }))
          .sort((a, b) =>
            sort === "slowest"
              ? (b.job.avg_duration_ms_24h ?? 0) -
                (a.job.avg_duration_ms_24h ?? 0)
              : RANK[a.status.tone] - RANK[b.status.tone] ||
                a.job.jobname.localeCompare(b.job.jobname),
          );
        const failing = rows.filter((row) => row.status.tone === "error");
        const known = health.data !== undefined;
        return (
          <div className="space-y-4">
            {summary && (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <StatCard
                  label="Scheduled jobs"
                  value={formatInt(jobs.length)}
                  hint={`${jobs.filter((job) => !job.active).length} paused`}
                />
                <StatCard
                  label="Failing now"
                  value={known || failing.length > 0 ? failing.length : "–"}
                  hint={
                    known
                      ? "Judged by what each job did"
                      : "The health checks have not been read"
                  }
                  tone={failing.length > 0 ? "bad" : known ? "good" : "default"}
                />
                <StatCard
                  label="Runs, last 24 hours"
                  value={formatInt(
                    jobs.reduce((sum, job) => sum + job.runs_24h, 0),
                  )}
                />
              </div>
            )}
            {health.error && (
              <p role="alert" className="text-sm text-rose-700">
                The health checks could not be read, so this shows only how each
                job ran in the database. {errorText(health.error)}
              </p>
            )}
            <DataTable
              emptyText="No scheduled job exists on this copy of the database."
              columns={[
                { key: "job", label: "Job" },
                { key: "status", label: "Status" },
                { key: "schedule", label: "Schedule (UTC)" },
                { key: "last", label: "Last run" },
                { key: "runs", label: "Runs, 24 h", align: "right" },
                {
                  key: "failed",
                  label: "Database failures, 24 h",
                  align: "right",
                },
                { key: "time", label: "Average SQL time", align: "right" },
              ]}
              rows={rows.map(({ job, status }) => ({
                key: job.jobname,
                cells: {
                  job: <span className="break-all">{job.jobname}</span>,
                  status: (
                    <div className="min-w-32 max-w-sm space-y-1">
                      <StatusPill tone={status.tone}>{status.label}</StatusPill>
                      {status.detail && (
                        <p className="break-words text-xs text-muted-foreground">
                          {status.detail}
                        </p>
                      )}
                    </div>
                  ),
                  schedule: (
                    <code className="whitespace-nowrap text-xs">
                      {job.schedule}
                    </code>
                  ),
                  last: (
                    <span className="whitespace-nowrap text-xs">
                      {formatDateTime(job.last_run_at)}
                    </span>
                  ),
                  runs: formatInt(job.runs_24h),
                  failed: formatInt(job.failures_24h),
                  time:
                    job.avg_duration_ms_24h === null
                      ? "–"
                      : `${formatInt(job.avg_duration_ms_24h)} ms`,
                },
              }))}
            />
            <p className="text-xs text-muted-foreground">
              SQL time is how long the database took to start the job. A price
              sync or a server function carries on after that.
            </p>
          </div>
        );
      }}
    </ReadState>
  );
}
