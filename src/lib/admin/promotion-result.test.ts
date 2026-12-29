import { describe, expect, it } from "vitest";
import { toPromotionResult } from "./promotion-result";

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
