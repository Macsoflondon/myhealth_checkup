import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

import { EnhancedComparisonTable } from "@/components/compare/EnhancedComparisonTable";
import { comparisonAwards } from "@/hooks/useEnhancedComparison";
import {
  toShownAccreditations,
  type AccreditationRow,
} from "@/lib/provider-accreditation";
import { TestProviders } from "@/test/test-providers";
import type { ComparisonResult, EnhancedTestData } from "@/types/comparison";

const test = (over: Partial<EnhancedTestData>): EnhancedTestData => ({
  id: "t1",
  testName: "PSA Test",
  provider: "Medichecks",
  providerId: "medichecks",
  providerLogo: "",
  category: "Cancer",
  basePrice: 49,
  gpConsultationIncluded: false,
  gpConsultationCost: null,
  phlebotomyIncluded: false,
  phlebotomyCost: null,
  totalEstimatedCost: 49,
  turnaround: null,
  turnaroundDays: null,
  sampleType: "venous",
  homeKitAvailable: null,
  clinicVisitAvailable: null,
  sampleTypeCode: null,
  collectionMethod: null,
  clinicalReviewType: null,
  clinicalReviewFee: null,
  totalExpectedCost: 49,
  wholePrice: 49,
  is_addon: false,
  collection_routes: null,
  biomarkerCount: null,
  biomarkersList: null,
  description: "",
  url: "https://provider.example/psa",
  urlVerified: null,
  ...over,
});

const row = (over: Partial<AccreditationRow>): AccreditationRow => ({
  provider_id: "clinilabs",
  scheme: "ukas",
  status: "verified",
  holder_name: null,
  holder_is_partner: false,
  reference: "27641",
  register_url: null,
  evidence_url: null,
  scope_note: null,
  covers_testing: null,
  checked_on: "2026-12-30",
  is_shown: true,
  ...over,
});

const result = (tests: EnhancedTestData[]): ComparisonResult => ({
  tests,
  ...comparisonAwards(tests),
  biomarkerOverlap: [],
  uniqueBiomarkers: {},
});

const two = [
  test({ id: "a", providerId: "clinilabs", provider: "Clinilabs" }),
  test({ id: "b", providerId: "lola-health", provider: "Lola Health" }),
];

const table = (
  rows: Partial<AccreditationRow>[],
  soldOut: string[] = [],
  tests = two,
) =>
  render(
    <TestProviders
      accreditations={toShownAccreditations(rows.map(row))}
      soldOut={soldOut}
    >
      <EnhancedComparisonTable
        result={result(tests)}
        onRemoveTest={() => undefined}
        onBookTest={() => undefined}
      />
    </TestProviders>,
  );

describe("accreditation in the side-by-side comparison", () => {
  it("shows each provider's badges from the record, and a dash where it shows none", () => {
    table([{}, { scheme: "cqc", covers_testing: true }]);
    expect(
      screen
        .getAllByTestId("accreditation-chip")
        .map((chip) => chip.textContent),
    ).toEqual([
      "UKAS labUKAS-accredited laboratory",
      "CQC registeredRegistered with the Care Quality Commission (CQC)",
    ]);
    expect(screen.getAllByText("None shown")).toHaveLength(1);
  });

  it("leaves the row out when the record shows nothing for the tests compared", () => {
    table([{ provider_id: "randox" }]);
    expect(screen.queryByText("Accreditation and registration")).toBeNull();
    expect(document.body.textContent).not.toMatch(/UKAS|CQC|ISO 15189/);
  });
});

describe("a sold-out test in the side-by-side comparison", () => {
  it("has no booking button", () => {
    table([], ["a"]);
    expect(screen.getAllByTestId("sold-out-notice")).toHaveLength(1);
    expect(
      screen.getAllByRole("button", { name: "Book this test" }),
    ).toHaveLength(1);
  });
});

describe("which test wins cheapest, fastest and widest", () => {
  const cheap = test({
    id: "cheap",
    wholePrice: 20,
    turnaroundDays: 2,
    biomarkerCount: 30,
  });
  const dear = test({
    id: "dear",
    wholePrice: 60,
    turnaroundDays: 5,
    biomarkerCount: 12,
  });

  it("picks the lowest price, the shortest stated time and the highest stated count", () => {
    expect(comparisonAwards([dear, cheap])).toEqual({
      bestValue: "cheap",
      fastestResults: "cheap",
      mostComprehensive: "cheap",
    });
  });

  it("gives a sold-out test no award", () => {
    expect(comparisonAwards([dear, cheap], (id) => id === "cheap")).toEqual({
      bestValue: "dear",
      fastestResults: "dear",
      mostComprehensive: "dear",
    });
  });

  it("keeps a test in stock or of unknown stock in the running", () => {
    expect(comparisonAwards([dear, cheap], () => false).bestValue).toBe(
      "cheap",
    );
  });

  it("gives no award for a figure no test states", () => {
    const bare = [
      test({ id: "x", wholePrice: null }),
      test({ id: "y", wholePrice: null }),
    ];
    expect(comparisonAwards(bare)).toEqual({
      bestValue: null,
      fastestResults: null,
      mostComprehensive: null,
    });
  });

  it("gives no award when the best figure is shared", () => {
    const twin = { ...cheap, id: "twin" };
    expect(comparisonAwards([cheap, twin, dear])).toEqual({
      bestValue: null,
      fastestResults: null,
      mostComprehensive: null,
    });
    // A tie behind the winner takes nothing from it.
    expect(
      comparisonAwards([dear, { ...dear, id: "also" }, cheap]).fastestResults,
    ).toBe("cheap");
  });

  it("gives no award to the only test that states a figure", () => {
    const silent = test({
      id: "silent",
      wholePrice: null,
      turnaroundDays: null,
      biomarkerCount: 0,
    });
    expect(comparisonAwards([silent, cheap])).toEqual({
      bestValue: null,
      fastestResults: null,
      mostComprehensive: null,
    });
  });

  it("gives no award when every test compared is sold out", () => {
    expect(comparisonAwards([dear, cheap], () => true)).toEqual({
      bestValue: null,
      fastestResults: null,
      mostComprehensive: null,
    });
  });
});
