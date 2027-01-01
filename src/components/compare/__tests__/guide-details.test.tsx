import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EducationalProviderDetails } from "@/components/compare/educational-provider-details";
import type { EducationalProvider } from "@/services/educational-test-catalogue";

const provider: EducationalProvider = {
  id: "a",
  providerId: "medichecks",
  name: "Clinilabs",
  testName: "Iron",
  headline: {
    amount: 50,
    text: "£50.00",
    label: "",
    shortLabel: "",
    note: null,
  },
  otherRoutes: [],
  testPrice: 50,
  turnaround: "Not stated",
  biomarkers: null,
  biomarkerNames: [],
  collection: "Not stated",
  checkedAt: null,
  review: null,
  bookingUrl: "",
};
const words = (over: Partial<EducationalProvider>) =>
  render(<EducationalProviderDetails provider={{ ...provider, ...over }} />)
    .container.textContent;

describe("a provider's line in a guide", () => {
  it("dates a price check in London, wherever it is rendered", () => {
    // 00:30 on 1 July in London is 30 June in UTC, where the server runs.
    expect(words({ checkedAt: "2026-06-30T23:30:00Z" })).toContain(
      "Last updated 01/07/2026",
    );
  });

  it("says which fact is not stated", () => {
    const text = words({});
    expect(text).toContain("Biomarkers not stated");
    expect(text).toContain("Result time not stated");
    expect(text).toContain("Collection not stated");
  });

  it("names a panel nobody has itemised, as the test's own page does", () => {
    expect(words({ biomarkerNames: ["Full Blood Count (FBC)"] })).toContain(
      "Full Blood Count (FBC)Result time",
    );
  });
});
