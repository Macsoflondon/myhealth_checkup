import { describe, expect, it } from "vitest";
import type { HealthCheck } from "@/api/supabase/control-figures.api";
import { jobStatus } from "./job-status";

const job = {
  jobname: "refresh-popular-tests-daily",
  active: true,
  last_status: "succeeded" as string | null,
  last_error: null as string | null,
};
const check = (over: Partial<HealthCheck> = {}): HealthCheck => ({
  check_id: "cron:refresh-popular-tests-daily",
  label: "Popular tests",
  status: "ok",
  detail: null,
  consecutive_failures: 0,
  failing_since: null,
  last_checked_at: "2026-12-29T12:50:00Z",
  ...over,
});

describe("jobStatus", () => {
  it("calls a job failing when its work failed, though its SQL succeeded", () => {
    expect(
      jobStatus(job, [check({ status: "down", detail: "HTTP 401" })]),
    ).toEqual({ tone: "error", label: "Failing", detail: "HTTP 401" });
  });

  it("does not call a job working when its result is unknown", () => {
    // Not read yet is not the same as no check covering the job.
    expect(jobStatus(job, undefined)).toEqual({
      tone: "idle",
      label: "Started",
      detail: "Its result is not known until the health checks are read.",
    });
    expect(jobStatus(job, []).detail).toMatch(/no health check covers it/);
    const at = Date.parse("2026-12-29T12:59:00Z");
    expect(jobStatus(job, [check()], at)).toMatchObject({
      tone: "ok",
      label: "Working",
    });
  });

  it("does not call a job working once the health checks have stopped", () => {
    const later = Date.parse("2026-12-29T13:16:00Z");
    expect(jobStatus(job, [check()], later)).toMatchObject({
      tone: "idle",
      label: "Not known",
    });
    // A failure found before they stopped still stands.
    expect(
      jobStatus(job, [check({ status: "down", detail: "HTTP 401" })], later),
    ).toMatchObject({ tone: "error", label: "Failing" });
    // A weekly job's own row is old while the checks run.
    expect(
      jobStatus(
        job,
        [
          check({ last_checked_at: "2026-12-24T05:10:00Z" }),
          check({
            check_id: "cron:other",
            last_checked_at: "2026-12-29T13:10:00Z",
          }),
        ],
        later,
      ),
    ).toMatchObject({ tone: "ok", label: "Working" });
  });

  it("judges the health check job by how fresh its checks are", () => {
    const health = { ...job, jobname: "system-health-check" };
    const at = Date.parse("2026-12-29T12:50:00Z");
    expect(jobStatus(health, [check()], at + 9 * 60_000)).toEqual({
      tone: "ok",
      label: "Working",
      detail: null,
    });
    expect(jobStatus(health, [check()], at + 26 * 60_000)).toMatchObject({
      tone: "error",
      label: "Failing",
    });
    // The newest check decides, whichever it is.
    expect(
      jobStatus(
        health,
        [check({ last_checked_at: "2026-12-29T09:00:00Z" }), check()],
        at + 9 * 60_000,
      ).label,
    ).toBe("Working");
    expect(
      jobStatus(
        { ...health, last_status: "failed", last_error: "timeout" },
        [check()],
        at,
      ),
    ).toEqual({
      tone: "error",
      label: "Failed in the database",
      detail: "timeout",
    });
    // Without the checks its result stays unknown, and a pause stays a pause.
    expect(jobStatus(health, undefined, at).label).toBe("Started");
    expect(jobStatus({ ...health, active: false }, [check()], at).label).toBe(
      "Paused",
    );
  });

  it("covers paused, never run, failed in the database and one miss", () => {
    expect(jobStatus({ ...job, active: false }, [check()]).label).toBe(
      "Paused",
    );
    expect(jobStatus({ ...job, last_status: null }, []).label).toBe(
      "Not run yet",
    );
    expect(
      jobStatus(
        { ...job, last_status: "failed", last_error: "relation missing" },
        [check()],
      ),
    ).toEqual({
      tone: "error",
      label: "Failed in the database",
      detail: "relation missing",
    });
    expect(
      jobStatus(job, [check({ consecutive_failures: 1, detail: "HTTP 502" })]),
    ).toMatchObject({ tone: "warn", detail: "HTTP 502" });
  });
});
