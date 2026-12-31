import { describe, expect, it } from "vitest";
import { describePromotionRun, toPromotionResult } from "./promotion-result";

describe("toPromotionResult", () => {
  it("reports the job's counts on success", () => {
    const result = toPromotionResult(200, {
      success: true,
      processed: 764,
      master_created: 3,
      mappings_upserted: 764,
      skipped: 0,
      errors: [],
    });
    expect(result).toMatchObject({
      ok: true,
      processed: 764,
      masterCreated: 3,
      mappingsUpserted: 764,
      skipped: 0,
      errorCount: 0,
    });
    expect(result.message).toBe(
      "764 listings read, 764 mappings written, 3 new master tests.",
    );
  });

  it("says which tests were left out and why, although the job answers 500", () => {
    const result = toPromotionResult(500, {
      success: false,
      processed: 764,
      mappings_upserted: 762,
      skipped: 2,
      skipped_reasons: { "It has no category page yet.": 2 },
      error_count: 0,
      errors: [],
    });
    expect(result).toMatchObject({ ok: false, skipped: 2 });
    expect(result.message).toBe(
      "764 listings read, 762 mappings written, 0 new master tests. 2 left out: it has no category page yet (2).",
    );
  });

  it("passes on the job's reason when no test and no write explains it", () => {
    expect(
      toPromotionResult(500, {
        success: false,
        processed: 2,
        mappings_upserted: 2,
        error: "The biomarker library could not be read.",
      }),
    ).toMatchObject({
      ok: false,
      message:
        "2 listings read, 2 mappings written, 0 new master tests. The biomarker library could not be read.",
    });
  });

  it("is not ok when rows failed", () => {
    const result = toPromotionResult(500, {
      success: false,
      processed: 30,
      mappings_upserted: 5,
      error_count: 25,
      errors: [{ id: "a", msg: "x" }],
    });
    expect(result.ok).toBe(false);
    expect(result.errorCount).toBe(25);
    expect(result.message).toContain("25 writes failed.");
    expect(result.message).not.toContain('x"');
  });

  it("names a refusal without echoing the job's body", () => {
    const result = toPromotionResult(401, { error: "Unauthorized" });
    expect(result).toMatchObject({ ok: false, status: 401, processed: 0 });
    expect(result.message).toBe(
      "The promotion job refused the server's credentials.",
    );
  });

  it("handles an unreachable job and a non-JSON answer", () => {
    expect(toPromotionResult(null, null).ok).toBe(false);
    expect(toPromotionResult(500, "boom")).toMatchObject({
      ok: false,
      status: 500,
    });
    expect(toPromotionResult(200, null).ok).toBe(false);
  });
});

describe("describePromotionRun", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  const row = (status: string, minutesAgo: number, details: unknown = null) =>
    describePromotionRun(
      {
        status,
        started_at: new Date(now - minutesAgo * 60_000).toISOString(),
        details,
      },
      now,
    );

  it("tells a run at work from one that was cut off", () => {
    expect(row("running", 1).label).toBe("Running");
    expect(row("running", 8)).toMatchObject({
      tone: "error",
      label: "Cut off",
    });
  });

  it("shows a finished run's counts, and a failed run as failed", () => {
    expect(row("completed", 9, { success: true, processed: 5 })).toMatchObject({
      tone: "ok",
      message: "5 listings read, 0 mappings written, 0 new master tests.",
    });
    expect(row("failed", 9, { error: "x" })).toMatchObject({
      tone: "error",
      label: "Failed",
    });
    expect(row("anything else", 9).tone).toBe("error");
  });

  it("says when another run is working", () => {
    expect(toPromotionResult(200, { already_running: true })).toMatchObject({
      ok: false,
      message: expect.stringContaining("Another run is working"),
    });
  });
});
