import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { TestProviderPriceTable } from "@/components/compare/TestProviderPriceTable";
import { BiomarkerChipList } from "@/components/tests/BiomarkerChipList";
import { mapProviderTestRow } from "@/lib/categoryTestMapper";
import { countWording, measuredLabel } from "@/lib/measured-label";
import {
  describeBiomarkers,
  statedBiomarkerCount,
} from "@/lib/resolve-test-fields";
import { describeSampleType } from "@/lib/sampleType";
import { buildTestSchema } from "@/lib/seo/structured-data";
import { buildTestSummary } from "@/lib/test-summary";
import {
  fromCategoryTestItem,
  fromProviderTest,
} from "@/lib/universalTestAdapter";
import { mergeViewPricing, toViewPricing } from "@/lib/viewPricing";
import { TestDataTransformer } from "@/services/transformers/testDataTransformer";

vi.mock("@/hooks/queries/useSoldOutTests", () => ({
  useSoldOutTests: () => ({ isSoldOut: () => false }),
}));

vi.mock("@/components/providers/ProviderRatingBadge", () => ({
  ProviderRatingBadge: () => null,
  default: () => null,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children?: ReactNode }) => <a href="/x">{children}</a>,
}));

const names = (n: number) => Array.from({ length: n }, (_, i) => `Marker ${i}`);

/** A listed row as every surface gets it: its own columns and the shared merge. */
const listed = (row: Record<string, unknown>) => {
  const base = {
    id: "t1",
    provider_id: "randox",
    test_name: "Everywoman Complete",
    category: "General Health",
    price: 416,
    is_active: true,
    url: "https://randoxhealth.com/p",
    image_url: null,
    description: null,
    biomarkers_list: null,
    ...row,
  };
  return mergeViewPricing(base, toViewPricing(base, undefined, []));
};
const UP_TO = { biomarker_count: 150, biomarker_count_qualifier: "up to" };
const FOODS = {
  biomarker_count: null,
  measurement_type: "foods_and_drinks",
  food_count: 200,
};

describe("a count reads as the provider states it", () => {
  it("keeps the provider's word and unit, and leaves an exact number alone", () => {
    for (const [row, expected] of [
      [UP_TO, "Up to 150 biomarkers"],
      [
        { biomarker_count: 45, biomarker_count_qualifier: "over" },
        "Over 45 biomarkers",
      ],
      [
        { biomarker_count: 10, biomarker_count_qualifier: "at least" },
        "At least 10 biomarkers",
      ],
      [FOODS, "200 foods and drinks"],
      [{ measurement_type: "foods", food_count: 286 }, "286 foods"],
      [{ biomarker_count: 24 }, null],
      // A word we do not know is not shown.
      [{ biomarker_count: 9, biomarker_count_qualifier: "about" }, null],
      [{ biomarker_count_qualifier: "up to" }, null],
    ] as const)
      expect(countWording(row), JSON.stringify(row)).toBe(expected);
  });

  it("reaches a card, a comparison and a test page through the shared merge", () => {
    for (const [row, label] of [
      [UP_TO, "Up to 150 biomarkers"],
      [FOODS, "200 foods and drinks"],
    ] as const) {
      const test = listed(row);
      expect(measuredLabel(test)).toBe(label);
      expect(describeBiomarkers(test).label).toBe(label);
      expect(measuredLabel(fromProviderTest(test as never))).toBe(label);
      const card = fromCategoryTestItem(
        mapProviderTestRow(test as never, "#fff"),
      );
      expect(measuredLabel(card)).toBe(label);
      expect(
        TestDataTransformer.transformSingle(test as never)?.countLabel,
      ).toBe(label);
    }
    // Foods are never a number of biomarkers.
    expect(statedBiomarkerCount(listed(FOODS))).toBeNull();
    expect(statedBiomarkerCount(listed(UP_TO))).toBe(150);
  });

  it("is in the table, the summary and the structured data", () => {
    const option = (id: string, extra: object) => ({
      id,
      providerId: "randox",
      providerName: id,
      price: 100,
      collection_routes: [],
      turnaroundTime: "Not stated",
      ...extra,
    });
    render(
      <TestProviderPriceTable
        testName="A test"
        providers={[
          option("one", {
            biomarkerCount: 150,
            countLabel: "Up to 150 biomarkers",
          }),
          option("two", { countLabel: "200 foods and drinks" }),
          option("three", { biomarkerCount: 12 }),
          option("four", {}),
        ]}
      />,
    );
    expect(screen.getAllByText(/Up to 150 biomarkers/).length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText(/200 foods and drinks/).length).toBeGreaterThan(
      0,
    );
    expect(document.body.textContent).not.toMatch(/\b0 biomarkers/);
    expect(
      buildTestSummary({
        testName: "Everywoman Complete",
        providerName: "Randox Health",
        measurementCount: 150,
        measurementLabel: "Up to 150 biomarkers",
      }),
    ).toBe(
      "Everywoman Complete is a private test from Randox Health, covering up to 150 biomarkers.",
    );
    const schema = (extra: object) =>
      JSON.stringify(
        buildTestSchema({
          testName: "T",
          providerName: "P",
          providerId: "p",
          url: "https://example.test/t",
          description: "d",
          ...extra,
        }),
      );
    expect(
      schema({ biomarkerCount: 150, biomarkerLabel: "Up to 150 biomarkers" }),
    ).toContain("Up to 150 biomarkers measured");
    expect(schema({ biomarkerLabel: "286 foods" })).toContain(
      "286 foods measured",
    );
    expect(schema({ biomarkerCount: 24 })).toContain("24 biomarkers measured");
    expect(schema({})).not.toContain("measured");
    expect(
      schema({ biomarkerLabel: "21 tests listed, including 1 panel" }),
    ).toContain('"21 tests listed, including 1 panel"');
  });

  it("heads a list that names a panel with words, not a number", () => {
    const { container } = render(
      <BiomarkerChipList
        biomarkers={["Full Blood Count (FBC)", "Ferritin", "CRP", "Iron"]}
        publishedCount={4}
        countLabel="4 tests listed, including 1 panel"
      />,
    );
    expect(container.querySelector("h4")?.textContent).toBe(
      "Biomarkers tested: 4 tests listed, including 1 panel",
    );
  });
});

describe("the number shown is the one the provider states", () => {
  it("shows the stated number, not the length of the names we hold", () => {
    // The five listed tests that differed on 31/12/2026.
    for (const [held, stated] of [
      [56, 67],
      [3, 24],
      [55, 66],
      [24, 295],
      [17, 18],
    ] as const) {
      const row = { biomarker_count: stated, biomarkers_list: names(held) };
      expect(describeBiomarkers(row).count).toBe(stated);
      expect(statedBiomarkerCount(row)).toBe(stated);
      expect(
        fromCategoryTestItem(mapProviderTestRow(listed(row) as never, "#fff"))
          .biomarker_count,
      ).toBe(stated);
    }
  });

  it("calls names names when the provider states no number", () => {
    const row = { biomarker_count: null, biomarkers_list: names(3) };
    expect(describeBiomarkers(row)).toEqual({
      count: null,
      label: "3 biomarkers named",
    });
    expect(measuredLabel(row)).toBe("3 biomarkers named");
    expect(statedBiomarkerCount(row)).toBeNull();
  });

  it("never states fewer than the names shown", () => {
    expect(
      describeBiomarkers({ biomarker_count: 2, biomarkers_list: names(5) })
        .count,
    ).toBe(5);
  });

  it("keeps a panel's own name until a number covers what is inside", () => {
    const list = ["Liver Profile", "Ferritin"];
    expect(
      describeBiomarkers({ biomarker_count: 2, biomarkers_list: list }),
    ).toEqual({ count: null, label: "Liver Profile + Ferritin" });
    expect(
      describeBiomarkers({ biomarker_count: 12, biomarkers_list: list }).label,
    ).toBe("12 biomarkers");
  });
});

describe("a sample taken either way", () => {
  it("reads as both ways", () => {
    for (const raw of ["Finger-prick or venous", "Finger-prick or Venous"])
      expect(describeSampleType(raw)).toMatchObject({
        token: "multiple",
        label: "Finger-prick or venous",
        isBlood: true,
      });
    expect(describeSampleType("Venous blood and urine or swab").label).toBe(
      "Blood and urine or swab",
    );
    expect(
      buildTestSummary({
        testName: "T",
        measurementCount: 3,
        sampleType: "Finger-prick or venous",
      }),
    ).toContain("by a finger-prick or venous blood sample");
  });
});
