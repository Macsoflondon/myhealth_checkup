import { describe, expect, it } from "vitest";
import {
  computeTotalExpectedCost as total,
  type ClinicalReviewType,
} from "@/lib/comparisonFormat";

// No price sync works a total out any more: the database does (migration
// 20261231100100, scenarios in scripts/sql-tests/run-provider-record.sh).
describe("the comparison total", () => {
  it("matches the owner's Peak Insights 70 example", () => {
    // £200 with your own phlebotomist, or £35 more for Lola's visit.
    expect(total(200, "self_arranged", 35)).toBe(200);
    expect(total(200, "fixed", 35)).toBe(235);
    expect(total(200, "from", 35)).toBe(235);
    expect(total(200, "varies", 35)).toBe(200);
    expect(total(89, "none", 0)).toBe(89);
    expect(total(200, null, null)).toBe(200);
    expect(total(null, "fixed", 35)).toBeNull();
  });

  it("adds a review fee only when the review is part of the test", () => {
    const withReview = (type: ClinicalReviewType) =>
      total(200, "none", 0, type, 49);
    for (const type of [
      "included",
      "gp_included",
      "consultant_included",
      "clinician_included",
    ] as const)
      expect(withReview(type)).toBe(249);
    for (const type of ["optional", "not_included", "not_available"] as const)
      expect(withReview(type)).toBe(200);
  });
});
