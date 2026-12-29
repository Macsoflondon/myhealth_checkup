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
    expect(jobStatus(job, undefined)).toMatchObject({
      tone: "idle",
      label: "Started",
    });
    expect(jobStatus(job, [check()])).toMatchObject({
      tone: "ok",
      label: "Working",
    });
  });

  it("covers paused, never run, did not start and one miss", () => {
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
      label: "Did not start",
      detail: "relation missing",
    });
    expect(
      jobStatus(job, [check({ consecutive_failures: 1, detail: "HTTP 502" })]),
    ).toMatchObject({ tone: "warn", detail: "HTTP 502" });
  });
});
