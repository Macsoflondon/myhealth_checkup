import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import { BiomarkerChipList } from "@/components/tests/BiomarkerChipList";
import { TestProviders } from "@/test/test-providers";
import {
  UniversalTestCard,
  UniversalTestDetailModal,
  type UniversalTestData,
} from "../UniversalTestCard";

const card = (over: Partial<UniversalTestData>): UniversalTestData => ({
  id: "t-1",
  provider_id: "clinilabs",
  collection_routes: null,
  test_name: "Amylase Blood Test",
  price: 39,
  url: null,
  biomarker_count: 1,
  ...over,
});
const words = (element: React.ReactElement) => {
  cleanup();
  return (
    render(element, { wrapper: TestProviders }).baseElement.textContent ?? ""
  );
};

describe("the facts on a test card", () => {
  it("writes one biomarker in the singular, on the card and in its details", () => {
    for (const element of [
      <UniversalTestCard key="card" test={card({})} />,
      <UniversalTestDetailModal
        key="modal"
        test={card({})}
        onClose={() => undefined}
      />,
    ]) {
      const text = words(element);
      expect(text).toContain("1 biomarker");
      expect(text).not.toContain("1 biomarkers");
    }
    expect(
      words(<UniversalTestCard test={card({ biomarker_count: 12 })} />),
    ).toContain("12 biomarkers");
    expect(
      words(
        <BiomarkerChipList
          biomarkers={[]}
          publishedCount={1}
          noun="allergens"
        />,
      ),
    ).toContain("lists 1 allergen for this test");
  });

  it("shows a stated time whole, and a dash when there is none", () => {
    const stated = "Results in 2 working days (estimated)";
    expect(
      words(
        <UniversalTestCard test={card({ turnaround_days_text: stated })} />,
      ),
    ).toContain(stated);
    expect(
      words(<UniversalTestCard test={card({ turnaround_days_text: null })} />),
    ).not.toMatch(/\d+ ?(?:-|\u2013)? ?\d* (?:working )?days/);
  });

  it("says in the grouped table that a time is not stated", () => {
    const row = {
      id: "a",
      testName: "Amylase",
      provider: "clinilabs",
      price: 39,
      collection_routes: null,
      homeKitAvailable: false,
      clinicVisitAvailable: true,
      gpReviewIncluded: false,
    };
    const { getByRole, container } = render(
      <GroupedTestsTable
        tests={[
          row,
          { ...row, id: "b", provider: "randox", turnaround: "Same Day" },
        ]}
      />,
      { wrapper: TestProviders },
    );
    getByRole("button", { name: "Expand all" }).click();
    return Promise.resolve().then(() => {
      const text = container.textContent ?? "";
      expect(text).not.toContain("2-5 days");
      expect(text).toMatch(
        /Not stated[\s\S]*Same Day|Same Day[\s\S]*Not stated/,
      );
    });
  });
});
