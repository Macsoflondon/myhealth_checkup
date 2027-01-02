import { expect, it } from "vitest";
import type { CompareTestData } from "@/types";
import { applyLocalFilters, defaultFilters } from "./useCompareTestsData";

const test = (
  id: string,
  provider: string,
  clinicalReviewType: CompareTestData["clinicalReviewType"],
) => ({ id, provider, clinicalReviewType }) as CompareTestData;

it("the clinical review filter reads each test's listing, not its provider", () => {
  const tests = [
    test("lola", "Lola Health", "included"),
    test("medichecks-none", "Medichecks", null),
    test("medichecks", "Medichecks", "included"),
    test("randox", "Randox Health", null),
    test("goodbody", "Goodbody Clinic", "optional"),
  ];
  expect(
    applyLocalFilters(tests, { ...defaultFilters, gpReview: true }).map(
      ({ id }) => id,
    ),
  ).toEqual(["lola", "medichecks"]);
  expect(applyLocalFilters(tests, defaultFilters)).toHaveLength(5);
});
