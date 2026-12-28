import { useEffect, useState } from "react";
import {
  cronJobFailed,
  fetchCronOverview,
  type CronJobOverview,
} from "@/api/supabase/control.api";
import { SectionShell, StatCard, HealthDot } from "../SectionShell";
import { Loader2 } from "lucide-react";
import { formatDateTime } from "@/lib/os/format";

export default function AutomationsSection() {
  const [jobs, setJobs] = useState<CronJobOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCronOverview()
      .then((rows) => {
        if (!cancelled) setJobs(rows);
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Could not load jobs");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const failedJobs = jobs.filter(cronJobFailed).length;
  const runs24h = jobs.reduce((sum, job) => sum + job.runs_24h, 0);

  return (
    <SectionShell title="Automation centre">
      <div className="grid grid-cols-3 gap-3 mb-6">
        <StatCard label="Scheduled jobs" value={jobs.length} />
        <StatCard label="Runs (24h)" value={runs24h.toLocaleString("en-GB")} />
        <StatCard
          label="Failed (latest run)"
          value={failedJobs}
          tone={failedJobs > 0 ? "bad" : "good"}
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground text-sm py-12">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading jobs…
        </div>
      ) : error ? (
        <p role="alert" className="py-8 text-sm text-rose-600">
          Scheduled jobs could not be loaded: {error}
        </p>
      ) : (
        <div className="rounded-xl border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-2">Job</th>
                <th className="text-left px-3 py-2">Schedule</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-right px-3 py-2">Runs (24h)</th>
                <th className="text-right px-3 py-2">Failures (24h)</th>
                <th className="text-left px-3 py-2">Last run</th>
                <th className="text-right px-3 py-2">Duration</th>
                <th className="text-left px-3 py-2">Last error</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.jobname} className="border-t">
                  <td className="px-3 py-2 font-medium">{job.jobname}</td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                    {job.schedule}
                  </td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-2">
                      <HealthDot
                        state={
                          !job.active
                            ? "idle"
                            : cronJobFailed(job)
                              ? "bad"
                              : job.last_status
                                ? "good"
                                : "idle"
                        }
                      />
                      {!job.active
                        ? "paused"
                        : (job.last_status ?? "not run yet")}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {job.runs_24h}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {job.failures_24h}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground tabular-nums">
                    {formatDateTime(job.last_run_at)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-xs">
                    {job.last_duration_ms != null
                      ? `${job.last_duration_ms} ms`
                      : "—"}
                  </td>
                  <td
                    className="px-3 py-2 text-xs text-rose-600 max-w-[280px] truncate"
                    title={job.last_error ?? undefined}
                  >
                    {job.last_error ?? ""}
                  </td>
                </tr>
              ))}
              {jobs.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-8 text-center text-muted-foreground text-sm"
                  >
                    No scheduled jobs found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </SectionShell>
  );
}
