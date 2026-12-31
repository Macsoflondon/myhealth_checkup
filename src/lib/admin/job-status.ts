/**
 * What a scheduled job really did. pg_cron only knows that a job's SQL ran,
 * and most jobs only send a request, so its "succeeded" says nothing about the
 * work. The health check cron:<job> reads the function log and the run logs.
 */
import type { HealthCheck } from "@/api/supabase/control-figures.api";
import type { CronJobOverview } from "@/api/supabase/control.api";

export interface JobStatus {
  tone: "ok" | "warn" | "error" | "idle";
  label: string;
  detail: string | null;
}

/** The job that runs every check. No check can cover it, so its checks do. */
const HEALTH_CHECK_JOB = "system-health-check";
/** It runs every ten minutes: two missed runs and a margin. */
const HEALTH_CHECK_LATE_MS = 25 * 60_000;

/**
 * pg_cron's "failed": the job's SQL raised an error. A job that works in SQL
 * can have done part of it by then, so this does not say it never began.
 */
const FAILED_IN_DATABASE = "Failed in the database";

const newestCheck = (checks: readonly HealthCheck[]): number =>
  Math.max(...checks.map((check) => Date.parse(check.last_checked_at)));

/** Pass `undefined` for the checks while they have not been read. */
export function jobStatus(
  job: Pick<
    CronJobOverview,
    "jobname" | "active" | "last_status" | "last_error"
  >,
  checks: readonly HealthCheck[] | undefined,
  now: number = Date.now(),
): JobStatus {
  if (!job.active) return { tone: "idle", label: "Paused", detail: null };
  if (job.jobname === HEALTH_CHECK_JOB && checks && checks.length > 0) {
    // Its work is the checks themselves: it did it when they are fresh.
    if (job.last_status === "failed")
      return {
        tone: "error",
        label: FAILED_IN_DATABASE,
        detail: job.last_error,
      };
    return now - newestCheck(checks) > HEALTH_CHECK_LATE_MS
      ? {
          tone: "error",
          label: "Failing",
          detail: "Its checks have not been renewed for over 25 minutes.",
        }
      : { tone: "ok", label: "Working", detail: null };
  }
  const check = checks?.find((c) => c.check_id === `cron:${job.jobname}`);
  if (check && check.status !== "ok")
    return {
      tone: "error",
      label: "Failing",
      detail: check.detail ?? job.last_error,
    };
  if (job.last_status === "failed")
    return { tone: "error", label: FAILED_IN_DATABASE, detail: job.last_error };
  if (check && check.consecutive_failures > 0)
    return { tone: "warn", label: "Failed last time", detail: check.detail };
  if (job.last_status === null)
    return { tone: "idle", label: "Not run yet", detail: null };
  // Every check is stored by the same run, so the newest of all says whether
  // the checks still run. A weekly job's own row is days old while they do.
  if (check && checks && now - newestCheck(checks) > HEALTH_CHECK_LATE_MS)
    return {
      tone: "idle",
      label: "Not known",
      detail: "It worked when last checked. The health checks have stopped.",
    };
  if (check) return { tone: "ok", label: "Working", detail: null };
  return {
    tone: "idle",
    label: "Started",
    detail: checks
      ? "Its result is not known: no health check covers it."
      : "Its result is not known until the health checks are read.",
  };
}
