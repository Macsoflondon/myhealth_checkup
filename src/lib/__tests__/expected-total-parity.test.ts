import { describe, expect, it } from "vitest";
import {
  computeTotalExpectedCost,
  type ClinicalReviewType,
  type CollectionFeeType,
} from "@/lib/comparisonFormat";
import { expectedTotal } from "../../../supabase/functions/_shared/scrape/expected-total";

const feeTypes: Array<CollectionFeeType | null> = [
  null,
  "none",
  "fixed",
  "from",
  "varies",
  "self_arranged",
];
const reviewTypes: Array<ClinicalReviewType | null> = [
  null,
  "included",
  "optional",
  "gp_included",
  "consultant_included",
  "clinician_included",
  "not_included",
  "not_available",
];

describe("stored total and comparison total share one rule", () => {
  it("gives the same total for every fee and review combination", () => {
    for (const price of [null, 0, 200])
      for (const feeType of feeTypes)
        for (const feeAmount of [null, 0, 35])
          for (const reviewType of reviewTypes)
            for (const reviewFee of [null, 0, 49])
              expect(
                expectedTotal(price, feeType, feeAmount, reviewType, reviewFee),
              ).toBe(
                computeTotalExpectedCost(
                  price,
                  feeType,
                  feeAmount,
                  reviewType,
                  reviewFee,
                ),
              );
  });

  it("matches the owner's Peak Insights 70 example", () => {
    // £200 with your own phlebotomist, or £35 more for Lola's visit.
    expect(expectedTotal(200, "self_arranged", 35)).toBe(200);
    expect(expectedTotal(200, "fixed", 35)).toBe(235);
    expect(expectedTotal(89, "none", 0)).toBe(89);
  });
});
