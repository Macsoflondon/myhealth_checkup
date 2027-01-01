import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

import { EnhancedComparisonTable } from "@/components/compare/EnhancedComparisonTable";
import {
  comparisonAwards,
  transformRawTestToEnhanced,
} from "@/hooks/useEnhancedComparison";
import {
  toShownAccreditations,
  type AccreditationRow,
} from "@/lib/provider-accreditation";
import { formatPrice } from "@/lib/comparisonFormat";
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
      screen.getAllByRole("button", { name: /^Book this test/ }),
    ).toHaveLength(1);
  });
});

describe("a test with no working link in the side-by-side comparison", () => {
  it.each([
    { url: null },
    { url: "https://www.clinilabs.co.uk/products/a", urlVerified: false },
  ])("links its own page, with no button that does nothing: %j", (link) => {
    table([], [], [{ ...two[0]!, ...link }, two[1]!]);
    expect(
      screen.getAllByRole("button", { name: /^Book this test/ }),
    ).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "View details" }).getAttribute("href"),
    ).toBe("/provider/clinilabs/tests/a");
  });
});

describe("a comparison column", () => {
  it("shows a price of 0 as missing", () => {
    table(
      [],
      [],
      two.map((t) => ({ ...t, basePrice: 0, totalExpectedCost: null })),
    );
    const label = screen.getByText("Test price");
    expect(label.parentElement!.textContent).toBe(
      "Test price—Not stated—Not stated",
    );
    expect(formatPrice(0)).toBe("—");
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

  it("does not call six working days faster than seven days", () => {
    // Medical Diagnosis and Randox, 01/01/2027.
    const listed = (id: string, turnaround_days_text: string) =>
      transformRawTestToEnhanced({
        id,
        turnaround_days_text,
        collection_routes: null,
      });
    const fastest = (working: string, calendar: string) =>
      comparisonAwards([listed("working", working), listed("days", calendar)])
        .fastestResults;
    expect(
      fastest("Results in 6 working days", "Results typically within 7 days"),
    ).toBe("days");
    // Five working days and seven days can end on the same day.
    expect(
      fastest("Results in 5 working days", "Results typically within 7 days"),
    ).toBeNull();
    expect(fastest("Results in 2 working days", "5 Days")).toBe("working");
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

  it("calls no test the widest when one counts something else, or in words", () => {
    for (const countLabel of [
      "18 cancer types",
      "Up to 150 biomarkers",
      "21 tests listed, including 1 panel",
    ]) {
      const worded = test({ id: "worded", biomarkerCount: 21, countLabel });
      expect(comparisonAwards([worded, dear]).mostComprehensive).toBeNull();
      expect(
        comparisonAwards([worded, dear, cheap]).mostComprehensive,
      ).toBeNull();
    }
  });

  it("gives no award when every test compared is sold out", () => {
    expect(comparisonAwards([dear, cheap], () => true)).toEqual({
      bestValue: null,
      fastestResults: null,
      mostComprehensive: null,
    });
  });
});

describe("how the sample is given in the side-by-side comparison", () => {
  const listed = (over: Parameters<typeof transformRawTestToEnhanced>[0]) =>
    transformRawTestToEnhanced(over);
  const clinic = {
    route: "clinic",
    label: "Clinic blood draw",
    cost: "added",
    fee: 35,
    total: 95,
  } as const;

  it("names the routes, whatever words the row holds", () => {
    // Stored words on 31/12/2026. None is a code, so the cell showed a tick
    // and no words. "self_arranged" and "clinic" read as "included".
    const { container } = table(
      [],
      [],
      [
        listed({
          id: "a",
          test_name: "One",
          provider_id: "clinilabs",
          price: 60,
          collection_method: "In-clinic appointment — venous blood draw",
          collection_routes: [clinic],
        }),
        listed({
          id: "b",
          test_name: "Two",
          provider_id: "lola-health",
          price: null,
          collection_method: null,
          collection_routes: null,
        }),
      ],
    );
    const cells = [...container.querySelectorAll(".grid")]
      .find((row) => row.textContent?.startsWith("Collection method"))!
      .querySelectorAll(":scope > div");
    expect(cells[1]!.textContent).toBe("Clinic blood draw");
    expect(cells[2]!.textContent).toContain("Not stated");
    expect(container.textContent).not.toMatch(/appointment included/i);
  });

  it("names every control by its test", () => {
    table([]);
    expect(
      screen
        .getAllByRole("button")
        .every((b) => b.textContent || b.getAttribute("aria-label")),
    ).toBe(true);
    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(2);
  });
});
