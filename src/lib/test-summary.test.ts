import { describe, expect, it } from "vitest";
import {
  buildTestSummary,
  cardDescription,
  resolveTestSummary,
} from "@/lib/test-summary";

describe("buildTestSummary", () => {
  it("summarises count, collection and turnaround from real fields", () => {
    const summary = buildTestSummary({
      testName: "Core Health 45",
      providerName: "Lola Health",
      measurementCount: 45,
      measurementType: "biomarkers",
      collectionMethod: "Venous blood draw at a partner clinic",
      turnaroundText: "2–3 working days",
      category: "General health",
    });
    expect(summary).toContain("45 biomarkers");
    expect(summary).toContain("Lola Health");
    expect(summary).toContain("2–3 working days");
  });

  it("uses singular labels and non-biomarker measurement types", () => {
    expect(
      buildTestSummary({
        testName: "Galleri",
        measurementCount: 1,
        measurementType: "cancers",
      }),
    ).toContain("1 cancer signal");
  });

  it("returns an empty string when there is nothing substantive to say", () => {
    expect(buildTestSummary({ testName: "Mystery test" })).toBe("");
  });

  it("prefers the provider's own description", () => {
    expect(
      resolveTestSummary("Provider copy.", {
        testName: "X",
        measurementCount: 10,
      }),
    ).toBe("Provider copy.");
  });

  it("falls back to a generated summary when the description is blank", () => {
    expect(
      resolveTestSummary("   ", { testName: "X", measurementCount: 10 }),
    ).toContain("10 biomarkers");
  });
});

describe("cardDescription", () => {
  const listing = { testName: "Ferritin", measurementCount: 3 };

  it("is nothing until the provider's words are read", () => {
    expect(cardDescription(undefined, listing)).toBeNull();
  });

  it("is the provider's words, unmarked", () => {
    expect(cardDescription("Checks your iron stores.", listing)).toEqual({
      text: "Checks your iron stores.",
      fromListing: false,
    });
  });

  it("marks a sentence built from the listing", () => {
    for (const none of [null, "", "Price includes the premium report."])
      expect(cardDescription(none, listing)).toEqual({
        text: "Ferritin is a private test, covering 3 biomarkers.",
        fromListing: true,
      });
    expect(cardDescription(null, { testName: "Ferritin" })).toBeNull();
  });
});
